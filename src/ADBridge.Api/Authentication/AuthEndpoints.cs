// Маршруты Identity: текущий пользователь, регистрация, вход и выход.
using ADBridge.Api.Contracts;
using ADBridge.Api.Data;
using ADBridge.Api.Workspace;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;

namespace ADBridge.Api.Authentication;

internal static class AuthEndpoints
{
    public static void MapAuthenticationEndpoints(this WebApplication app)
    {
        app.MapGet("/api/auth/csrf", (HttpContext context, IAntiforgery antiforgery) =>
        {
            var tokens = antiforgery.GetAndStoreTokens(context);
            return Results.Ok(new { token = tokens.RequestToken });
        });

        app.MapGet("/api/auth/me", async (HttpContext context, UserManager<AppUser> users) =>
        {
            var user = await users.GetUserAsync(context.User);
            if (user is null)
            {
                return Results.Ok(new CurrentUserResponse(false, null));
            }

            return Results.Ok(new CurrentUserResponse(true, await ToResponseAsync(user, users)));
        });

        var auth = app.MapGroup("/api/auth").AddEndpointFilter(ApiErrorCatalog.WithCodes).AddEndpointFilter(AuthSecurity.ValidateCsrfAsync);
        auth.MapPhone();
        // Identity проверяет пароль, хранит его хеш и назначает обычную роль User.
        auth.MapPost("/register", async (RegisterRequest request, UserManager<AppUser> users, SignInManager<AppUser> signIn) =>
        {
            var name = request.Name?.Trim() ?? string.Empty;
            var email = request.Email?.Trim() ?? string.Empty;
            if (name.Length is < 2 or > 80 || email.Length is < 3 or > 254 || string.IsNullOrWhiteSpace(request.Password))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["request"] = ["Проверьте имя, email и пароль."]
                });
            }

            if (await users.FindByEmailAsync(email) is not null)
            {
                return Results.Conflict(new { message = "Аккаунт с таким email уже существует." });
            }

            var user = new AppUser { Name = name, Email = email, UserName = email, EmailConfirmed = true };
            var created = await users.CreateAsync(user, request.Password);
            if (!created.Succeeded)
            {
                return Results.ValidationProblem(ToErrors(created.Errors));
            }

            var roleResult = await users.AddToRoleAsync(user, "User");
            if (!roleResult.Succeeded)
            {
                await users.DeleteAsync(user);
                return Results.Problem("Не удалось назначить роль аккаунту.", statusCode: StatusCodes.Status500InternalServerError);
            }

            await signIn.SignInAsync(user, isPersistent: true);
            return Results.Ok(new CurrentUserResponse(true, await ToResponseAsync(user, users)));
        });

        // Вход через Identity с ограничением неудачных попыток и проверкой блокировки.
        auth.MapPost("/login", async (LoginRequest request, UserManager<AppUser> users, SignInManager<AppUser> signIn) =>
        {
            var email = request.Email?.Trim() ?? string.Empty;
            var user = await users.FindByEmailAsync(email);
            if (user is null || !(await signIn.PasswordSignInAsync(user, request.Password ?? string.Empty,
                isPersistent: true, lockoutOnFailure: true)).Succeeded)
            {
                return Results.Json(new { message = "Неверный email или пароль." }, statusCode: StatusCodes.Status401Unauthorized);
            }

            if (ModerationAccess.Restricted(user, DateTime.UtcNow))
            {
                await signIn.SignOutAsync();
                return ModerationAccess.Denied(user);
            }
            return Results.Ok(new CurrentUserResponse(true, await ToResponseAsync(user, users)));
        });

        auth.MapPost("/logout", async (SignInManager<AppUser> signIn) =>
        {
            await signIn.SignOutAsync();
            return Results.NoContent();
        });
    }

    private static async Task<UserResponse> ToResponseAsync(AppUser user, UserManager<AppUser> users)
    {
        return new UserResponse(user.Name, user.Email ?? string.Empty, await users.IsInRoleAsync(user, "Admin"), user.AvatarId);
    }

    private static Dictionary<string, string[]> ToErrors(IEnumerable<IdentityError> errors)
    {
        return errors.GroupBy(error => error.Code)
            .ToDictionary(group => group.Key, group => group.Select(error => error.Description).ToArray());
    }
}
