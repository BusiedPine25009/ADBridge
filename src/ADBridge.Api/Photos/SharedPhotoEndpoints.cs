// Хранение и проверка доступа к аватарам, портфолио и материалам размещения, общие методы загрузки.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace ADBridge.Api.Workspace;

internal static class SharedPhotoEndpoints
{
    public static readonly RequestSizeLimitAttribute RequestLimit = new(6 * 1024 * 1024);
    public static readonly RequestSizeLimitAttribute DealRequestLimit = new(26 * 1024 * 1024);

    public static async Task<IResult> Get(Guid id, AppDbContext db, PhotoStorage storage, ClaimsPrincipal user,
        HttpContext context, CancellationToken ct)
    {
        var current = user.FindFirstValue(ClaimTypes.NameIdentifier)!;
        var photo = await db.SharedPhotos.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id &&
            (db.Users.Any(account => account.AvatarId == id) ||
             db.PortfolioEntries.Any(entry => entry.PhotoId == id) ||
             db.DealSubmissions.Any(submission => (submission.PhotoId == id || submission.ExtraPhotos.Any(photo => photo.PhotoId == id)) &&
                (submission.Deal.Offer.AdvertiserId == current || submission.Deal.Offer.PublisherId == current))), ct);
        if (photo is null) return MissingPhoto();

        context.Response.Headers.CacheControl = "private, no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        try { return Results.File(storage.Open(id), photo.ContentType); }
        catch (FileNotFoundException) { return MissingPhoto(); }
        catch (DirectoryNotFoundException) { return MissingPhoto(); }
    }

    public static async Task<IFormCollection?> ReadForm(HttpRequest request, CancellationToken ct)
    {
        if (!request.HasFormContentType) return null;
        try { return await request.ReadFormAsync(ct); }
        catch (InvalidDataException) { return null; }
        catch (BadHttpRequestException) { return null; }
    }

    public static bool TryReadPhoto(IFormCollection form, out IFormFile? file, out string? contentType)
    {
        file = form.Files.GetFile("photo");
        contentType = file is null ? null : PhotoStorage.ReadContentType(file);
        return form.Files.Count == (file is null ? 0 : 1) && (file is null || contentType is not null);
    }

    // A failed database commit can have an ambiguous outcome. Keep the file in that case.
    public static Task SaveAsync(AppDbContext db, PhotoStorage storage, IFormFile? file, string? contentType,
        Action<SharedPhoto?> apply, IDbContextTransaction transaction, CancellationToken ct) =>
        SaveManyAsync(db, storage, file is null ? [] : [(file, contentType!)], photos => apply(photos.SingleOrDefault()), transaction, ct);

    public static async Task SaveManyAsync(AppDbContext db, PhotoStorage storage,
        IReadOnlyList<(IFormFile File, string ContentType)> files, Action<IReadOnlyList<SharedPhoto>> apply,
        IDbContextTransaction transaction, CancellationToken ct)
    {
        var photos = new List<SharedPhoto>();
        var committing = false;
        try
        {
            foreach (var (file, contentType) in files)
            {
                var photo = new SharedPhoto { Id = await storage.WriteAsync(file, ct), ContentType = contentType };
                photos.Add(photo);
                db.SharedPhotos.Add(photo);
            }
            apply(photos);
            await db.SaveChangesAsync(ct);
            committing = true;
            await transaction.CommitAsync(ct);
        }
        catch
        {
            if (!committing) storage.Remove(photos.Select(photo => photo.Id));
            throw;
        }
    }

    public static IResult InvalidPhoto() =>
        Results.BadRequest(new { message = "Прикрепите одно фото JPG, PNG или WebP до 5 МБ и до 36 Мп." });

    private static IResult MissingPhoto() => Results.NotFound(new { message = "Фотография недоступна." });
}
