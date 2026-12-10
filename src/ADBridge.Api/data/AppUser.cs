using Microsoft.AspNetCore.Identity;

namespace ADBridge.Api.Data;

public sealed class AppUser : IdentityUser
{
    public string Name { get; set; } = string.Empty;
}
