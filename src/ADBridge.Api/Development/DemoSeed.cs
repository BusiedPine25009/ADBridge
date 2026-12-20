// Подготовка демонстрационных аккаунтов и примеров записей для учебного проекта.
using System.Security.Claims;
using System.Text.Json;
using ADBridge.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Development;

internal static class DemoSeed
{
    private const string ClaimType = "adbridge.local-demo-account";
    private static readonly DemoAccount[] Accounts =
    [
        new("advertiser", "Рекламодатель (Демо)", "User"),
        new("publisher", "Владелец площадки (Демо)", "User"),
        new("admin", "Администратор (Демо)", "Admin")
    ];

    public static async Task RunAsync(IServiceProvider services)
    {
        var passwords = await JsonSerializer.DeserializeAsync<string[]>(Console.OpenStandardInput());
        if (passwords is null || passwords.Length != Accounts.Length ||
            passwords.Any(password => string.IsNullOrWhiteSpace(password) || password.Length < 20) ||
            passwords.Distinct(StringComparer.Ordinal).Count() != Accounts.Length)
        {
            throw new InvalidOperationException("Передайте три разных пароля через скрипт подготовки демо.");
        }

        var db = services.GetRequiredService<AppDbContext>();
        var users = services.GetRequiredService<UserManager<AppUser>>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        var accounts = new Dictionary<string, AppUser>(StringComparer.Ordinal);
        for (var index = 0; index < Accounts.Length; index++)
        {
            var entry = Accounts[index];
            accounts.Add(entry.Key, await GetOrCreateAsync(users, entry, passwords[index]));
        }

        await AddPlacementsAsync(db, accounts["publisher"].Id);
        await AddRequestAsync(db, accounts["advertiser"].Id, "3c157cd2-4e94-4e3f-a069-17e4ac07dbe1",
            "Демо: продвижение городской кофейни",
            "Нужен баннер возле остановки с заметным макетом и адресом новой точки.", "Алматы", "banner", 95000);
        await AddRequestAsync(db, accounts["publisher"].Id, "3c157cd2-4e94-4e3f-a069-17e4ac07dbe2",
            "Демо: набор участников городского фестиваля",
            "Ищем автора с местной аудиторией для анонса программы фестиваля.", "Астана", "blogger", 175000);

        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        Console.WriteLine(JsonSerializer.Serialize(accounts.ToDictionary(pair => pair.Key, pair => pair.Value.Email)));
    }

    private static async Task<AppUser> GetOrCreateAsync(UserManager<AppUser> users, DemoAccount entry, string password)
    {
        var marker = new Claim(ClaimType, entry.Key);
        var marked = await users.GetUsersForClaimAsync(marker);
        if (marked.Count > 1)
        {
            throw new InvalidOperationException($"В базе несколько демо-аккаунтов с меткой {entry.Key}.");
        }
        if (marked.SingleOrDefault() is { } existing)
        {
            if (existing.PasswordHash is null || users.PasswordHasher.VerifyHashedPassword(existing, existing.PasswordHash, password)
                == PasswordVerificationResult.Failed)
            {
                throw new InvalidOperationException($"Пароль в локальном файле не подходит к существующему демо-аккаунту {entry.Key}.");
            }

            var isAdmin = await users.IsInRoleAsync(existing, "Admin");
            if (string.IsNullOrWhiteSpace(existing.Email) || isAdmin != (entry.Role == "Admin") ||
                !await users.IsInRoleAsync(existing, entry.Role))
            {
                throw new InvalidOperationException($"Проверьте email и роль существующего демо-аккаунта {entry.Key}.");
            }
            return existing;
        }

        var localPart = $"demo-{entry.Key}";
        var email = $"{localPart}@adbridge.example";
        for (var suffix = 2; await users.FindByEmailAsync(email) is not null || await users.FindByNameAsync(email) is not null; suffix++)
        {
            email = $"{localPart}-{suffix}@adbridge.example";
        }

        var created = new AppUser
        {
            Name = entry.Name,
            Email = email,
            UserName = email,
            EmailConfirmed = true
        };

        Ensure(await users.CreateAsync(created, password), entry.Key);
        Ensure(await users.AddToRoleAsync(created, entry.Role), entry.Key);
        Ensure(await users.AddClaimAsync(created, marker), entry.Key);
        return created;
    }

    private static async Task AddPlacementsAsync(AppDbContext db, string ownerId)
    {
        await AddPlacementAsync(db, ownerId, "a9d52fe9-f68f-425c-9a32-185a3cb05db1",
            "Демо: баннер у метро «Алмалы»", "Уличный баннер рядом с выходом из метро.", "Алматы", "banner", 75000);
        await AddPlacementAsync(db, ownerId, "a9d52fe9-f68f-425c-9a32-185a3cb05db2",
            "Демо: цифровой экран у кинотеатра", "Экран у входа в кинотеатр. Ролики до 15 секунд.", "Астана", "screen", 120000);
    }

    private static async Task AddPlacementAsync(AppDbContext db, string ownerId, string key,
        string title, string description, string city, string format, long price)
    {
        var id = Guid.Parse(key);
        if (await db.Placements.AnyAsync(item => item.Id == id)) return;

        db.Placements.Add(new Placement
        {
            Id = id,
            OwnerId = ownerId,
            Title = title,
            TitleKey = title.ToUpperInvariant(),
            Description = description,
            City = city,
            CityKey = city.ToUpperInvariant(),
            Format = format,
            PriceKzt = price,
            IsPublished = true,
            WasPublished = true
        });
    }

    private static async Task AddRequestAsync(AppDbContext db, string ownerId, string key,
        string title, string description, string city, string format, long budget)
    {
        var id = Guid.Parse(key);
        if (await db.AdRequests.AnyAsync(item => item.Id == id)) return;

        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(7));
        db.AdRequests.Add(new AdRequest
        {
            Id = id,
            OwnerId = ownerId,
            Title = title,
            Description = description,
            City = city,
            Format = format,
            BudgetKzt = budget,
            StartDate = start,
            EndDate = start.AddDays(13),
            CreatedAtUtc = DateTime.UtcNow
        });
    }

    private static void Ensure(IdentityResult result, string key)
    {
        if (result.Succeeded) return;
        throw new InvalidOperationException($"Не удалось подготовить демо-аккаунт {key}: {string.Join(", ", result.Errors.Select(error => error.Code))}.");
    }

    private sealed record DemoAccount(string Key, string Name, string Role);
}
