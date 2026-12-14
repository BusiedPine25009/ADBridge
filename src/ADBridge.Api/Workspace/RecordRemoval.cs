using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static class RecordRemoval
{
    public static async Task<IResult> List(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var placements = db.Placements.Where(item => item.OwnerId == owner && item.DeletedAtUtc != null && !item.IsArchived)
            .Select(item => new { item.Id, item.Title, Kind = "placement", DeletedAtUtc = item.DeletedAtUtc!.Value });
        var requests = db.AdRequests.Where(item => item.OwnerId == owner && item.DeletedAtUtc != null && !item.IsArchived)
            .Select(item => new { item.Id, item.Title, Kind = "request", DeletedAtUtc = item.DeletedAtUtc!.Value });
        var items = await placements.Concat(requests).OrderByDescending(item => item.DeletedAtUtc)
            .ThenBy(item => item.Kind).ThenBy(item => item.Id).ToListAsync(ct);
        return Results.Ok(items.Select(item => new
        {
            item.Id, item.Title, item.Kind, DeletedAtUtc = DateTime.SpecifyKind(item.DeletedAtUtc, DateTimeKind.Utc)
        }));
    }

    public static Task<IResult> DeletePlacement(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        MoveToTrash(id, true, db, Owner(user), ct);

    public static Task<IResult> DeleteRequest(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        MoveToTrash(id, false, db, Owner(user), ct);

    private static async Task<IResult> MoveToTrash(Guid id, bool placement, AppDbContext db, string owner, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var site = placement ? await db.Placements
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner && !item.IsArchived, ct) : null;
        var request = placement ? null : await db.AdRequests
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner && !item.IsArchived, ct);
        if (site is null && request is null) return Missing();
        if (site?.DeletedAtUtc is not null || request?.DeletedAtUtc is not null) return Results.NoContent();

        var offers = db.PlacementOffers.Where(item => placement ? item.PlacementId == id : item.RequestId == id);
        if (await offers.AnyAsync(item => item.Status == "pending", ct))
            return Results.Conflict(new { message = placement
                ? "Сначала отклоните ожидающие входящие предложения в разделе «Предложения»."
                : "Сначала отзовите ожидающие исходящие предложения в разделе «Предложения»." });

        var deletedAt = DateTime.UtcNow;
        if (site is not null) site.DeletedAtUtc = deletedAt;
        if (request is not null) request.DeletedAtUtc = deletedAt;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(CancellationToken.None);
        return Results.NoContent();
    }

    public static async Task<IResult> RestorePlacement(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var owned = db.Placements.Where(item => item.Id == id && item.OwnerId == owner && !item.IsArchived);
        var updated = await owned.Where(item => item.DeletedAtUtc != null)
            .ExecuteUpdateAsync(update => update.SetProperty(item => item.DeletedAtUtc, (DateTime?)null)
                .SetProperty(item => item.IsPublished, false), ct);
        return updated > 0 || await owned.AnyAsync(ct) ? Results.NoContent() : Missing();
    }

    public static async Task<IResult> RestoreRequest(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var owned = db.AdRequests.Where(item => item.Id == id && item.OwnerId == owner && !item.IsArchived);
        var updated = await owned.Where(item => item.DeletedAtUtc != null)
            .ExecuteUpdateAsync(update => update.SetProperty(item => item.DeletedAtUtc, (DateTime?)null), ct);
        return updated > 0 || await owned.AnyAsync(ct) ? Results.NoContent() : Missing();
    }

    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Missing() => Results.NotFound(new { message = "Запись не найдена или недоступна." });
}
