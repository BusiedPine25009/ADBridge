using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static class RecordRemoval
{
    public static Task<IResult> DeletePlacement(Guid id, AppDbContext db, PhotoStorage storage, ClaimsPrincipal user, CancellationToken ct) =>
        Delete(id, true, db, storage, user, ct);

    public static Task<IResult> DeleteRequest(Guid id, AppDbContext db, PhotoStorage storage, ClaimsPrincipal user, CancellationToken ct) =>
        Delete(id, false, db, storage, user, ct);

    private static async Task<IResult> Delete(Guid id, bool placement, AppDbContext db, PhotoStorage storage,
        ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = user.FindFirstValue(ClaimTypes.NameIdentifier);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var site = placement ? await db.Placements.Include(item => item.Photos)
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner, ct) : null;
        var request = placement ? null : await db.AdRequests.Include(item => item.Photos)
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner, ct);
        if (site is null && request is null)
            return Results.NotFound(new { message = "Запись не найдена или недоступна." });

        var offers = db.PlacementOffers.Where(item => placement ? item.PlacementId == id : item.RequestId == id);
        if (await offers.AnyAsync(item => item.Status == "pending", ct))
            return Results.Conflict(new { message = placement
                ? "Сначала отклоните ожидающие входящие предложения в разделе «Предложения»."
                : "Сначала отзовите ожидающие исходящие предложения в разделе «Предложения»." });

        var archived = await offers.AnyAsync(ct);
        Guid[] removedFiles = [];
        if (archived)
        {
            if (site is not null)
            {
                site.IsArchived = true;
                site.IsPublished = false;
            }
            if (request is not null) request.IsArchived = true;
        }
        else
        {
            if (site is not null)
            {
                removedFiles = site.Photos.Select(item => item.StorageId).ToArray();
                db.RecordPhotos.RemoveRange(site.Photos);
                db.Remove(site);
            }
            if (request is not null)
            {
                removedFiles = request.Photos.Select(item => item.StorageId).ToArray();
                db.RecordPhotos.RemoveRange(request.Photos);
                db.Remove(request);
            }
        }

        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(CancellationToken.None);
        storage.Remove(removedFiles);
        return Results.Ok(new { archived });
    }
}
