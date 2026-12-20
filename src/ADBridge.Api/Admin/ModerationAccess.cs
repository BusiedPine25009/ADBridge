// Общие проверки ограничений аккаунтов, личных блокировок и модерации публикаций.
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace ADBridge.Api.Workspace;

internal static class ModerationAccess
{
    public static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;

    public static bool Restricted(AppUser user, DateTime now) =>
        user.RestrictionReason is not null && (user.RestrictedUntilUtc is null || user.RestrictedUntilUtc > now);

    public static IResult Denied(AppUser user) => Results.Json(new
    {
        code = "account_restricted",
        reason = user.RestrictionReason,
        until = user.RestrictedUntilUtc,
        message = "Доступ к аккаунту ограничен. Причина: " + user.RestrictionReason +
            (user.RestrictedUntilUtc is { } until ? " До " + until.ToString("yyyy-MM-dd HH:mm") + " UTC." : " Срок не установлен.")
    }, statusCode: 403);

    public static Task<bool> Blocked(AppDbContext db, string first, string second, CancellationToken ct) =>
        db.UserBlocks.AnyAsync(item =>
            (item.BlockerId == first && item.BlockedId == second) ||
            (item.BlockerId == second && item.BlockedId == first), ct);

    public static IResult InteractionDenied() =>
        Results.Json(new { message = "Прямые предложения и личные сообщения между этими аккаунтами ограничены." }, statusCode: 403);

    public static IResult PublicationDenied() =>
        Results.Conflict(new { message = "Публикация скрыта модератором." });
}
