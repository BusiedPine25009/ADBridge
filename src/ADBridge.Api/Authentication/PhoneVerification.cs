// Нормализация номера, код подтверждения, доставка и адаптация Identity для телефонных аккаунтов.
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using ADBridge.Api.Data;
using Microsoft.AspNetCore.Identity;

namespace ADBridge.Api.Workspace;

internal sealed class PhoneVerification(IConfiguration configuration, IWebHostEnvironment environment, IHttpClientFactory clients)
{
    private readonly byte[] digestKey = configuration["Phone:CodeSecret"] is { Length: >= 32 } secret
        ? SHA256.HashData(Encoding.UTF8.GetBytes(secret)) : RandomNumberGenerator.GetBytes(32);

    private bool Local => environment.IsDevelopment() && configuration.GetValue<bool>("Phone:Local");
    private Uri? Webhook => Uri.TryCreate(configuration["Phone:Webhook"], UriKind.Absolute, out var uri) &&
        uri.Scheme == Uri.UriSchemeHttps && string.IsNullOrEmpty(uri.UserInfo) ? uri : null;

    public string? Delivery => Local ? "local" :
        Webhook is not null && configuration["Phone:Token"] is { Length: > 0 } &&
        configuration["Phone:CodeSecret"] is { Length: >= 32 } ? "sms" : null;

    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length > 40 ||
            !Regex.IsMatch(value.Trim(), @"^[+0-9 ()-]+$")) return null;
        var phone = new string(value.Where(ch => ch is '+' or (>= '0' and <= '9')).ToArray());
        if (phone.Length == 10 && !phone.StartsWith('+')) phone = "+7" + phone;
        else if (phone.Length == 11 && phone[0] is '7' or '8') phone = "+7" + phone[1..];
        return Regex.IsMatch(phone, @"^\+[1-9][0-9]{7,14}$") ? phone : null;
    }

    public string Digest(string number, string subject, Guid nonce, string code) =>
        Convert.ToHexString(HMACSHA256.HashData(digestKey, Encoding.UTF8.GetBytes($"{number}:{subject}:{nonce:N}:{code}")));

    public async Task<bool> Deliver(string number, string code, Guid nonce, CancellationToken ct)
    {
        try
        {
            if (Local)
            {
                var directory = configuration["Phone:Outbox"] ?? Path.Combine(environment.ContentRootPath, "data", "phone-outbox");
                if (OperatingSystem.IsWindows())
                {
                    Directory.CreateDirectory(directory);
                    await File.WriteAllTextAsync(Path.Combine(directory, $"{nonce:N}.txt"), code, ct);
                    return true;
                }
                Directory.CreateDirectory(directory, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
                await using var file = new FileStream(Path.Combine(directory, $"{nonce:N}.txt"), new FileStreamOptions
                {
                    Mode = FileMode.CreateNew, Access = FileAccess.Write, UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite
                });
                await file.WriteAsync(Encoding.UTF8.GetBytes(code), ct);
                return true;
            }

            using var request = new HttpRequestMessage(HttpMethod.Post, Webhook);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", configuration["Phone:Token"]);
            request.Content = JsonContent.Create(new { to = number, text = $"ADBridge: код подтверждения {code}" });
            using var client = clients.CreateClient("phone-sms");
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            return response.IsSuccessStatusCode;
        }
        catch (Exception error) when (error is HttpRequestException or IOException or UnauthorizedAccessException or OperationCanceledException)
        {
            return false;
        }
    }
}

internal sealed class PhoneAwareUserValidator : IUserValidator<AppUser>
{
    private readonly UserValidator<AppUser> emailValidator = new();

    public Task<IdentityResult> ValidateAsync(UserManager<AppUser> manager, AppUser user)
    {
        if (user.Email is null && user.PhoneNumber is { } number && user.PhoneNumberConfirmed &&
            user.UserName == number && PhoneVerification.Normalize(number) == number)
            return Task.FromResult(IdentityResult.Success);
        return emailValidator.ValidateAsync(manager, user);
    }
}
