// Чтение публичных профилей, изменение своего профиля, аватара и портфолио.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static class ProfileEndpoints
{
    public static void MapProfileReads(this RouteGroupBuilder group)
    {
        group.MapGet("/profiles/me", (AppDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
            GetProfile(UserId(user), db, user, ct));
        group.MapGet("/profiles/{id}", GetProfile);
        group.MapGet("/shared-photos/{id:guid}", SharedPhotoEndpoints.Get);
    }

    public static void MapProfileWrites(this RouteGroupBuilder group)
    {
        group.MapPut("/profiles/me", SaveProfile).WithMetadata(SharedPhotoEndpoints.RequestLimit);
        group.MapPut("/profiles/me/portfolio/{id:guid}", SaveEntry).WithMetadata(SharedPhotoEndpoints.RequestLimit);
        group.MapDelete("/profiles/me/portfolio/{id:guid}", RemoveEntry);
    }

    // Формируем публичные данные профиля с отдельными полями, доступными владельцу.
    private static async Task<IResult> GetProfile(string id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var account = await db.Users.Where(item => item.Id == id)
            .Select(item => new { item.Id, item.Name, description = item.ProfileDescription, city = item.ProfileCity, item.AvatarId })
            .SingleOrDefaultAsync(ct);
        if (account is null) return Missing();
        var isMine = UserId(user) == id;
        var published = db.Placements.AsNoTracking().Where(item => item.OwnerId == id && item.IsPublished &&
            !item.IsArchived && item.DeletedAtUtc == null);
        var placements = await published.OrderBy(item => item.Title).ThenBy(item => item.Id)
            .Select(item => new
            {
                item.Id, item.Title, item.City, item.Format,
                coverId = item.Photos.OrderBy(photo => photo.Position).Select(photo => (Guid?)photo.Id).FirstOrDefault()
            }).ToListAsync(ct);

        var entries = await db.PortfolioEntries.AsNoTracking().Where(item => item.OwnerId == id)
            .OrderBy(item => item.Title).ThenBy(item => item.Id)
            .Select(item => new
            {
                item.Id, item.Title, item.Description, item.PhotoId,
                PlacementId = published.Any(site => site.Id == item.PlacementId) ? item.PlacementId : null
            }).Where(item => isMine || item.PhotoId != null || item.PlacementId != null).ToListAsync(ct);

        var received = db.DealReviews.AsNoTracking().Where(item => item.RecipientId == id);
        var rating = await received.GroupBy(_ => 1).Select(group => new
        {
            count = group.Count(), average = group.Average(item => item.Rating)
        }).SingleOrDefaultAsync(ct);
        var reviews = await received.OrderByDescending(item => item.CreatedAtUtc).ThenBy(item => item.DealId)
            .Take(20).Select(item => new { item.Rating, item.Text, author = item.Author.Name, authorId = item.AuthorId })
            .ToListAsync(ct);

        var isFollowing = !isMine && await db.Follows.AnyAsync(item => item.AuthorId == id && item.FollowerId == UserId(user), ct);
        var followerCount = await db.Follows.CountAsync(item => item.AuthorId == id, ct);
        var followingCount = await db.Follows.CountAsync(item => item.FollowerId == id, ct);
        var isBlocked = !isMine && await db.UserBlocks.AnyAsync(item => item.BlockerId == UserId(user) && item.BlockedId == id, ct);
        return Results.Ok(new { account, isMine, isFollowing, isBlocked, followerCount, followingCount, placements, entries, rating, reviews });
    }

    // Изменение профиля и аватара выполняется от имени текущего пользователя.
    private static async Task<IResult> SaveProfile(HttpRequest request, AppDbContext db, PhotoStorage storage,
        ClaimsPrincipal user, CancellationToken ct)
    {
        var form = await SharedPhotoEndpoints.ReadForm(request, ct);
        if (form is null || !SharedPhotoEndpoints.TryReadPhoto(form, out var file, out var contentType))
            return SharedPhotoEndpoints.InvalidPhoto();
        var name = form["name"].ToString().Trim();
        var description = Clean(form["description"].ToString());
        var city = Clean(form["city"].ToString());
        if (name.Length is < 2 or > 80 || description?.Length > 500 || city?.Length > 100)
            return Bad("Проверьте имя (2–80 символов), описание (до 500) и город (до 100).");

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var account = await db.Users.SingleOrDefaultAsync(item => item.Id == UserId(user), ct);
        if (account is null) return Missing();
        var old = account.AvatarId is { } avatarId && (file is not null || form["removePhoto"] == "true")
            ? await db.SharedPhotos.FindAsync([avatarId], ct) : null;
        await SharedPhotoEndpoints.SaveAsync(db, storage, file, contentType, photo =>
        {
            account.Name = name;
            account.ProfileDescription = description;
            account.ProfileCity = city;
            if (photo is not null || form["removePhoto"] == "true") account.AvatarId = photo?.Id;
            if (old is not null) db.SharedPhotos.Remove(old);
        }, transaction, ct);
        if (old is not null) storage.Remove([old.Id]);
        return Results.Ok(new { account.Name, account.AvatarId });
    }

    private static async Task<IResult> SaveEntry(Guid id, HttpRequest request, AppDbContext db, PhotoStorage storage,
        ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        var form = await SharedPhotoEndpoints.ReadForm(request, ct);
        if (form is null || !SharedPhotoEndpoints.TryReadPhoto(form, out var file, out var contentType))
            return SharedPhotoEndpoints.InvalidPhoto();
        var title = form["title"].ToString().Trim();
        var description = Clean(form["description"].ToString());
        var link = Clean(form["placementId"].ToString());
        if (id == Guid.Empty || title.Length is < 1 or > 120 || description?.Length > 1000)
            return Bad("Укажите название до 120 символов и описание до 1000 символов.");

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var item = await db.PortfolioEntries.Include(entry => entry.Photo).SingleOrDefaultAsync(entry => entry.Id == id, ct);
        if (item is not null && item.OwnerId != current) return Missing();
        Guid? placementId = null;
        if (link is not null)
        {
            if (!Guid.TryParse(link, out var parsed) || !await db.Placements.AnyAsync(site => site.Id == parsed &&
                site.OwnerId == current && site.IsPublished && !site.IsArchived && site.DeletedAtUtc == null, ct))
                return Bad("Выберите свою опубликованную площадку.");
            placementId = parsed;
        }
        var old = file is not null || form["removePhoto"] == "true" ? item?.Photo : null;
        if (file is null && placementId is null && (item?.Photo is null || old is not null))
            return Bad("Добавьте фотографию или выберите опубликованную площадку.");

        await SharedPhotoEndpoints.SaveAsync(db, storage, file, contentType, photo =>
        {
            if (item is null)
            {
                item = new PortfolioEntry { Id = id, OwnerId = current, Title = title };
                db.PortfolioEntries.Add(item);
            }
            item.Title = title;
            item.Description = description;
            item.PlacementId = placementId;
            if (photo is not null || old is not null) item.Photo = photo;
            if (old is not null) db.SharedPhotos.Remove(old);
        }, transaction, ct);
        if (old is not null) storage.Remove([old.Id]);
        return Results.NoContent();
    }

    private static async Task<IResult> RemoveEntry(Guid id, AppDbContext db, PhotoStorage storage,
        ClaimsPrincipal user, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var item = await db.PortfolioEntries.Include(entry => entry.Photo)
            .SingleOrDefaultAsync(entry => entry.Id == id && entry.OwnerId == UserId(user), ct);
        if (item is null) return Missing();
        db.PortfolioEntries.Remove(item);
        if (item.Photo is not null) db.SharedPhotos.Remove(item.Photo);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        if (item.PhotoId is { } photo) storage.Remove([photo]);
        return Results.NoContent();
    }

    private static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();
    private static string UserId(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Missing() => Results.NotFound(new { message = "Профиль или работа недоступны." });
    private static IResult Bad(string message) => Results.BadRequest(new { message });
}
