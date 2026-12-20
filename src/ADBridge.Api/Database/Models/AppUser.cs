// Модель аккаунта на основе ASP.NET Core Identity с профилем и ограничениями доступа.
using Microsoft.AspNetCore.Identity;

namespace ADBridge.Api.Data;

public sealed class AppUser : IdentityUser
{
    public string? ProfileDescription { get; set; }
    public string? ProfileCity { get; set; }
    public Guid? AvatarId { get; set; }

    public string? RestrictionReason { get; set; }
    public DateTime? RestrictedUntilUtc { get; set; }

    public string Name { get; set; } = string.Empty;
}
