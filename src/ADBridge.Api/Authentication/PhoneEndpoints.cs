// Маршруты регистрации, входа и привязки телефонного номера через код.
using System.Security.Claims;
using System.Security.Cryptography;
using ADBridge.Api.Contracts;
using ADBridge.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static class PhoneEndpoints
{
    public static void MapPhone(this RouteGroupBuilder auth)
    {
        auth.MapPost("/phone/code", (NumberInput input, AppDbContext db, PhoneVerification phone, CancellationToken ct) =>
            Issue(input, "register", db, phone, ct)).RequireRateLimiting("phone");
        auth.MapPost("/phone/register", Register).RequireRateLimiting("phone");
        auth.MapPost("/phone/login", Login).RequireRateLimiting("phone");
        var owned = auth.MapGroup("/phone/linked").RequireAuthorization();
        owned.MapGet("", async (UserManager<AppUser> users, ClaimsPrincipal principal) =>
        {
            var user = await users.GetUserAsync(principal);
            return Results.Ok(new { number = user?.PhoneNumberConfirmed == true ? user.PhoneNumber : null });
        });
        owned.MapPost("/code", (NumberInput input, ClaimsPrincipal principal, AppDbContext db, PhoneVerification phone, CancellationToken ct) =>
            Issue(input, LinkSubject(principal), db, phone, ct)).RequireRateLimiting("phone");
        owned.MapPost("", LinkNumber).RequireRateLimiting("phone");
    }

    private static async Task<IResult> Issue(NumberInput input, string subject, AppDbContext db,
        PhoneVerification phone, CancellationToken ct)
    {
        var number = PhoneVerification.Normalize(input.Number);
        if (number is null) return Bad("Укажите номер телефона с кодом страны.");
        if (phone.Delivery is not { } delivery)
            return Results.Json(new { message = "Доставка кодов сейчас недоступна." }, statusCode: 503);
        var now = DateTime.UtcNow;
        var code = RandomNumberGenerator.GetInt32(1_000_000).ToString("D6", System.Globalization.CultureInfo.InvariantCulture);
        var nonce = Guid.NewGuid();
        await using (var transaction = await db.Database.BeginTransactionAsync(ct))
        {
            var record = await db.Set<PhoneChallenge>().FindAsync([number], ct);
            if (record is not null && (record.SentUtc.AddSeconds(60) > now ||
                (record.WindowUtc.AddHours(1) > now && record.SendCount >= 5)))
                return Results.Json(new { message = "Лимит отправки достигнут. Повторите позже." }, statusCode: 429);
            if (record is null)
            {
                record = new PhoneChallenge { Number = number, Subject = subject, Digest = "" };
                db.Add(record);
            }
            if (record.WindowUtc.AddHours(1) <= now)
            {
                record.WindowUtc = now;
                record.SendCount = 0;
            }
            record.SendCount++;
            record.Subject = subject;
            record.Nonce = nonce;
            record.Digest = phone.Digest(number, subject, nonce, code);
            record.FailedAttempts = 0;
            record.Used = false;
            record.SentUtc = now;
            record.ExpiresUtc = now.AddMinutes(5);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        return await phone.Deliver(number, code, nonce, ct)
            ? Results.Ok(new { delivery })
            : Results.Json(new { message = "Не удалось доставить код. Запросите новый через минуту." }, statusCode: 503);
    }

    private static async Task<IResult> Register(RegisterInput input, AppDbContext db, PhoneVerification phone,
        UserManager<AppUser> users, SignInManager<AppUser> signIn, CancellationToken ct)
    {
        var number = PhoneVerification.Normalize(input.Number);
        var name = input.Name?.Trim();
        if (number is null || name is null || name.Length is < 2 or > 80 || string.IsNullOrWhiteSpace(input.Password))
            return Bad("Проверьте номер, имя и пароль.");

        var user = new AppUser { Name = name, PhoneNumber = number, PhoneNumberConfirmed = true, UserName = number };
        foreach (var validator in users.PasswordValidators)
        {
            var valid = await validator.ValidateAsync(users, user, input.Password);
            if (!valid.Succeeded) return Bad("Пароль должен содержать не менее 8 символов, цифру, заглавную и строчную буквы.");
        }

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (!await Verify(number, "register", input.Code, db, phone, ct))
        {
            await transaction.CommitAsync(ct);
            return InvalidCode();
        }
        if (await db.Users.AnyAsync(item => item.PhoneNumberConfirmed && item.PhoneNumber == number, ct))
        {
            await transaction.CommitAsync(ct);
            return Results.Conflict(new { message = "Номер уже привязан к аккаунту." });
        }
        if (!(await users.CreateAsync(user, input.Password)).Succeeded) return Bad("Не удалось создать аккаунт.");
        if (!(await users.AddToRoleAsync(user, "User")).Succeeded) return Results.Problem("Не удалось назначить роль.");
        await transaction.CommitAsync(ct);
        await signIn.SignInAsync(user, isPersistent: true);
        return Results.Ok(new CurrentUserResponse(true, new UserResponse(user.Name, "", false, user.AvatarId)));
    }

    private static async Task<IResult> Login(LoginInput input, AppDbContext db, UserManager<AppUser> users,
        SignInManager<AppUser> signIn, CancellationToken ct)
    {
        var number = PhoneVerification.Normalize(input.Number);
        var user = number is null ? null : await db.Users.SingleOrDefaultAsync(item =>
            item.PhoneNumber == number && item.PhoneNumberConfirmed, ct);
        if (user is null || !(await signIn.PasswordSignInAsync(user, input.Password ?? "", true, true)).Succeeded)
            return Results.Json(new { message = "Неверный номер или пароль." }, statusCode: 401);

        if (ModerationAccess.Restricted(user, DateTime.UtcNow))
        {
            await signIn.SignOutAsync();
            return ModerationAccess.Denied(user);
        }
        return Results.Ok(new CurrentUserResponse(true, new UserResponse(user.Name, user.Email ?? "",
            await users.IsInRoleAsync(user, "Admin"), user.AvatarId)));
    }

    private static async Task<IResult> LinkNumber(ConfirmInput input, ClaimsPrincipal principal,
        AppDbContext db, PhoneVerification phone, UserManager<AppUser> users, CancellationToken ct)
    {
        var number = PhoneVerification.Normalize(input.Number);
        if (number is null) return Bad("Укажите номер телефона с кодом страны.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var user = await users.GetUserAsync(principal);
        if (user is null) return Results.Unauthorized();
        if (user.PhoneNumberConfirmed && user.PhoneNumber != number)
            return Results.Conflict(new { message = "К аккаунту уже привязан подтверждённый номер." });
        if (!await Verify(number, LinkSubject(principal), input.Code, db, phone, ct))
        {
            await transaction.CommitAsync(ct);
            return InvalidCode();
        }
        if (await db.Users.AnyAsync(item => item.PhoneNumberConfirmed && item.PhoneNumber == number && item.Id != user.Id, ct))
        {
            await transaction.CommitAsync(ct);
            return Results.Conflict(new { message = "Номер уже привязан к аккаунту." });
        }
        user.PhoneNumber = number;
        user.PhoneNumberConfirmed = true;
        if (!(await users.UpdateAsync(user)).Succeeded) return Bad("Не удалось привязать номер.");
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<bool> Verify(string number, string subject, string? code,
        AppDbContext db, PhoneVerification phone, CancellationToken ct)
    {
        var record = await db.Set<PhoneChallenge>().FindAsync([number], ct);
        if (record is null || record.Subject != subject || record.Used || record.ExpiresUtc <= DateTime.UtcNow ||
            record.FailedAttempts >= 5) return false;
        var valid = code is { Length: 6 } && code.All(char.IsAsciiDigit) &&
            CryptographicOperations.FixedTimeEquals(Convert.FromHexString(record.Digest),
                Convert.FromHexString(phone.Digest(number, subject, record.Nonce, code)));
        if (valid) record.Used = true;
        else record.FailedAttempts++;
        await db.SaveChangesAsync(ct);
        return valid;
    }

    private static string LinkSubject(ClaimsPrincipal user) => "link:" + user.FindFirstValue(ClaimTypes.NameIdentifier);
    private static IResult Bad(string message) => Results.BadRequest(new { message });
    private static IResult InvalidCode() => Bad("Код неверен, просрочен или уже использован.");

    private sealed record NumberInput(string? Number);
    private sealed record LoginInput(string? Number, string? Password);
    private sealed record ConfirmInput(string? Number, string? Code);
    private sealed record RegisterInput(string? Number, string? Code, string? Name, string? Password);
}
