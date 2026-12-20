// Перенос записей в корзину, восстановление и очистка с сохранением истории связанных сделок.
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

    // Перенос сохраняет ID и фотографии; проверяются владелец и ожидающие предложения.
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
            return Results.Conflict(new { message = "Сначала обработайте ожидающие предложения в разделе «Предложения»." });

        var deletedAt = DateTime.UtcNow;
        if (site is not null) site.DeletedAtUtc = deletedAt;
        if (request is not null)
        {
            request.DeletedAtUtc = deletedAt;
            request.Audience = null;
            request.PublishedAtUtc = null;
        }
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

    public static async Task<IResult> Impact(string kind, Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var exists = kind switch
        {
            "placement" => await db.Placements.AnyAsync(item => item.Id == id && item.OwnerId == owner && !item.IsArchived, ct),
            "request" => await db.AdRequests.AnyAsync(item => item.Id == id && item.OwnerId == owner && !item.IsArchived, ct),
            _ => false
        };
        if (!exists) return Missing();
        var deals = await db.PlacementDeals.AsNoTracking().Where(deal =>
            deal.CompletedAtUtc == null && deal.CancelledAtUtc == null &&
            (kind == "placement" ? deal.Offer.PlacementId == id : deal.Offer.RequestId == id))
            .OrderByDescending(deal => deal.AcceptedAtUtc).Select(deal => new
            {
                deal.Id, deal.PlacementTitle, deal.AmountKzt, deal.StartDate, deal.EndDate
            }).ToListAsync(ct);
        return Results.Ok(deals);
    }

    public static Task<IResult> PurgeOne(string kind, Guid id, AppDbContext db, PhotoStorage storage,
        ClaimsPrincipal user, CancellationToken ct) =>
        kind is "placement" or "request" ? Purge(kind, id, null, db, storage, Owner(user), ct)
            : Task.FromResult(Missing());

    public static Task<IResult> Empty(TrashSelection selection, AppDbContext db, PhotoStorage storage,
        ClaimsPrincipal user, CancellationToken ct) =>
        Purge(null, null, selection, db, storage, Owner(user), ct);

    private static async Task<IResult> Purge(string? kind, Guid? id, TrashSelection? selection,
        AppDbContext db, PhotoStorage storage, string owner, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var placements = await db.Placements.Where(item => item.OwnerId == owner && !item.IsArchived &&
            item.DeletedAtUtc != null && (id == null || (kind == "placement" && item.Id == id))).ToListAsync(ct);
        var requests = await db.AdRequests.Where(item => item.OwnerId == owner && !item.IsArchived &&
            item.DeletedAtUtc != null && (id == null || (kind == "request" && item.Id == id))).ToListAsync(ct);
        if (placements.Count + requests.Count == 0) return id == null ? Results.NoContent() : Missing();
        var placementIds = placements.Select(item => item.Id).ToHashSet();
        var requestIds = requests.Select(item => item.Id).ToHashSet();
        if (selection != null && (!placementIds.SetEquals(selection.Placements ?? []) ||
            !requestIds.SetEquals(selection.Requests ?? [])))
            return Results.Conflict(new { message = "Корзина изменилась. Обновите список и подтвердите очистку снова." });

        var references = await db.PlacementOffers.Where(offer =>
            placementIds.Contains(offer.PlacementId) || requestIds.Contains(offer.RequestId))
            .Select(offer => new { offer.PlacementId, offer.RequestId }).ToListAsync(ct);
        var usedPlacements = references.Select(item => item.PlacementId).ToHashSet();
        var usedRequests = references.Select(item => item.RequestId).ToHashSet();
        var hardPlacements = placementIds.Except(usedPlacements).ToArray();
        var hardRequests = requestIds.Except(usedRequests).ToArray();
        var photos = await db.RecordPhotos.Where(photo =>
            (photo.PlacementId != null && hardPlacements.Contains(photo.PlacementId.Value)) ||
            (photo.AdRequestId != null && hardRequests.Contains(photo.AdRequestId.Value)))
            .ToListAsync(ct);

        foreach (var item in placements)
        {
            if (usedPlacements.Contains(item.Id))
            {
                item.IsArchived = true;
                item.IsPublished = false;
            }
            else db.Placements.Remove(item);
        }
        foreach (var item in requests)
        {
            if (usedRequests.Contains(item.Id)) item.IsArchived = true;
            else db.AdRequests.Remove(item);
        }
        db.RecordPhotos.RemoveRange(photos);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(CancellationToken.None);
        storage.Remove(photos.Select(photo => photo.StorageId));
        return Results.NoContent();
    }

    internal sealed record TrashSelection(Guid[]? Placements, Guid[]? Requests);
    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Missing() => Results.NotFound(new { message = "Запись не найдена или недоступна." });
}
