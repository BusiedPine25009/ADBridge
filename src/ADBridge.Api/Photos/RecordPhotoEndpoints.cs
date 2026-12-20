// Загрузка, удаление и выдача фотографий площадок и заявок с учётом владельца.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static class PhotoEndpoints
{
    public static readonly RequestSizeLimitAttribute RequestLimit = new(26 * 1024 * 1024);

    // Перед выдачей фотографии проверяем видимость связанной записи.
    public static async Task<IResult> Get(Guid id, AppDbContext db, PhotoStorage storage, ClaimsPrincipal user,
        HttpContext context, CancellationToken ct)
    {
        var owner = Owner(user);
        var item = await db.RecordPhotos.AsNoTracking().SingleOrDefaultAsync(photo => photo.Id == id &&
            ((photo.Placement != null && photo.Placement.DeletedAtUtc == null && (photo.Placement.OwnerId == owner ||
                (photo.Placement.IsPublished && !photo.Placement.IsArchived))) ||
             (photo.AdRequest != null && photo.AdRequest.DeletedAtUtc == null && photo.AdRequest.OwnerId == owner)), ct);
        if (item is null) return Missing();

        context.Response.Headers.CacheControl = "private, no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        try { return Results.File(storage.Open(item.StorageId), item.ContentType); }
        catch (FileNotFoundException) { return Missing(); }
        catch (DirectoryNotFoundException) { return Missing(); }
    }

    public static Task<IResult> SavePlacement(Guid id, HttpRequest request, AppDbContext db,
        PhotoStorage storage, ClaimsPrincipal user, CancellationToken ct) =>
        Save(id, true, request, db, storage, Owner(user), ct);

    public static Task<IResult> SaveRequest(Guid id, HttpRequest request, AppDbContext db,
        PhotoStorage storage, ClaimsPrincipal user, CancellationToken ct) =>
        Save(id, false, request, db, storage, Owner(user), ct);

    private static async Task<IResult> Save(Guid recordId, bool placement, HttpRequest request,
        AppDbContext db, PhotoStorage storage, string owner, CancellationToken ct)
    {
        Task<bool> CanEdit() => placement
            ? db.Placements.AnyAsync(item => item.Id == recordId && item.OwnerId == owner && item.DeletedAtUtc == null && !item.IsArchived, ct)
            : db.AdRequests.AnyAsync(item => item.Id == recordId && item.OwnerId == owner && item.DeletedAtUtc == null && !item.IsArchived && !item.IsCancelled, ct);

        if (!await CanEdit()) return Missing();
        if (!request.HasFormContentType) return Invalid("Передайте список фотографий.");
        IFormCollection form;
        try { form = await request.ReadFormAsync(ct); }
        catch (BadHttpRequestException) { return Invalid("Общий размер фотографий превышает допустимый."); }
        catch (InvalidDataException) { return Invalid("Не удалось прочитать фотографии."); }

        var photoIds = new List<Guid>();
        foreach (var value in form["photoId"])
        {
            if (!Guid.TryParse(value, out var id) || id == Guid.Empty || photoIds.Contains(id))
                return Invalid("Проверьте список фотографий.");
            photoIds.Add(id);
        }
        if (photoIds.Count > PhotoStorage.MaxPhotos || form.Files.Count > PhotoStorage.MaxPhotos)
            return Invalid("Можно добавить до 5 фотографий.");

        var uploads = new Dictionary<Guid, (IFormFile File, string Type)>();
        foreach (var file in form.Files)
        {
            if (!Guid.TryParse(file.Name, out var id) || !photoIds.Contains(id) || uploads.ContainsKey(id))
                return Invalid("Проверьте список фотографий.");
            ct.ThrowIfCancellationRequested();
            var type = PhotoStorage.ReadContentType(file);
            if (type is null) return Invalid("Добавьте читаемые фото JPG, PNG или WebP до 5 МБ и до 36 Мп.");
            uploads[id] = (file, type);
        }

        var created = new List<Guid>();
        var committed = false;
        var commitStarted = false;
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            if (!await CanEdit()) return Missing();
            var photos = await db.RecordPhotos.Where(photo =>
                placement ? photo.PlacementId == recordId : photo.AdRequestId == recordId).ToListAsync(ct);
            var existing = photos.ToDictionary(photo => photo.Id);
            var newIds = photoIds.Where(id => !existing.ContainsKey(id)).ToArray();
            if (newIds.Any(id => !uploads.ContainsKey(id)) ||
                await db.RecordPhotos.AnyAsync(photo => newIds.Contains(photo.Id), ct))
                return Invalid("Список фотографий изменился. Обновите карточку.");

            var obsolete = photos.Where(photo => !photoIds.Contains(photo.Id)).ToArray();
            db.RecordPhotos.RemoveRange(obsolete);
            for (var position = 0; position < photoIds.Count; position++)
            {
                var id = photoIds[position];
                if (existing.TryGetValue(id, out var photo))
                {
                    photo.Position = position;
                    continue;
                }

                var upload = uploads[id];
                var storageId = await storage.WriteAsync(upload.File, ct);
                created.Add(storageId);
                db.RecordPhotos.Add(new RecordPhoto
                {
                    Id = id, StorageId = storageId, ContentType = upload.Type, Position = position,
                    PlacementId = placement ? recordId : null, AdRequestId = placement ? null : recordId
                });
            }
            await db.SaveChangesAsync(ct);
            commitStarted = true;
            await transaction.CommitAsync(CancellationToken.None);
            committed = true;
            storage.Remove(obsolete.Select(photo => photo.StorageId));
            return Results.NoContent();
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return Results.Problem("Не удалось сохранить фотографии. Повторите попытку.", statusCode: 500);
        }
        finally
        {
            // If the result of committing is uncertain, keep files that may already be referenced.
            if (!committed && !commitStarted) storage.Remove(created);
        }
    }

    private static IResult Invalid(string message) => Results.ValidationProblem(new Dictionary<string, string[]> { ["photos"] = [message] });
    private static IResult Missing() => Results.NotFound(new { message = "Запись или фотография не найдена или недоступна." });
    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
}
