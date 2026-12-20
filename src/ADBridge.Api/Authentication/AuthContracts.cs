// DTO авторизации: JSON-схема входа, регистрации и текущего пользователя.
namespace ADBridge.Api.Contracts;

public sealed record RegisterRequest(string Name, string Email, string Password);
public sealed record LoginRequest(string Email, string Password);
public sealed record UserResponse(string Name, string Email, bool IsAdmin, Guid? AvatarId);
public sealed record CurrentUserResponse(bool Authenticated, UserResponse? User);
