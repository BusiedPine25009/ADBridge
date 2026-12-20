// Создаёт начального администратора по конфигурации при запуске.
using ADBridge.Api.Data;
using Microsoft.AspNetCore.Identity;

namespace ADBridge.Api.Development;

internal static class AdminSeed
{
    public static async Task SeedConfiguredAdminAsync(IConfiguration configuration, UserManager<AppUser> users)
    {
        var email = configuration["Admin:Email"]?.Trim();
        var password = configuration["Admin:Password"];
        if (string.IsNullOrWhiteSpace(email) && string.IsNullOrWhiteSpace(password))
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
        {
            throw new InvalidOperationException("Set both Admin:Email and Admin:Password to bootstrap the local administrator.");
        }

        var admin = await users.FindByEmailAsync(email);
        if (admin is null)
        {
            admin = new AppUser
            {
                Name = configuration["Admin:Name"]?.Trim() is { Length: > 0 } name ? name : "Администратор",
                Email = email,
                UserName = email,
                EmailConfirmed = true
            };
            var created = await users.CreateAsync(admin, password);
            if (!created.Succeeded)
            {
                throw new InvalidOperationException($"Could not create configured admin: {string.Join("; ", created.Errors.Select(error => error.Description))}");
            }
        }

        if (!await users.IsInRoleAsync(admin, "Admin"))
        {
            var added = await users.AddToRoleAsync(admin, "Admin");
            if (!added.Succeeded)
            {
                throw new InvalidOperationException($"Could not assign the Admin role: {string.Join("; ", added.Errors.Select(error => error.Description))}");
            }
        }
    }
}
