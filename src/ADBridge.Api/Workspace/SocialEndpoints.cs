using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static class SocialEndpoints
{
    public static void MapSocialReads(this RouteGroupBuilder group)
    {
        group.MapGet("/subscriptions", ListFollows);
        group.MapGet("/subscriptions/placements", ListAnnouncements);
        group.MapGet("/subscriptions/feed", ListFeed);
        group.MapGet("/notifications", ListNotifications);
        group.MapGet("/notifications/unread-count", async (AppDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        {
            var current = Owner(user);
            return Results.Ok(new { count = await db.Notifications.CountAsync(item => item.RecipientId == current && !item.IsRead, ct) });
        });
    }

    public static void MapSocialWrites(this RouteGroupBuilder group)
    {
        group.MapPut("/subscriptions/{author}", Follow);
        group.MapDelete("/subscriptions/{author}", Unfollow);
        group.MapPost("/placements/{id:guid}/announce", Announce);
        group.MapPut("/notifications/{id:long}/read", MarkRead);
    }

    private static async Task<IResult> ListFollows(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        return Results.Ok(await db.Follows.Where(item => item.FollowerId == current)
            .OrderBy(item => item.Author.Name).ThenBy(item => item.AuthorId)
            .Select(item => new { id = item.AuthorId, item.Author.Name, item.Author.AvatarId }).ToListAsync(ct));
    }

    internal static IQueryable<PlacementAnnouncement> FollowedAnnouncements(AppDbContext db, string current) =>
        db.Set<PlacementAnnouncement>().Where(item => db.Placements.Any(site => site.Id == item.PlacementId &&
            site.IsPublished && !site.IsArchived && site.DeletedAtUtc == null &&
            db.Follows.Any(follow => follow.AuthorId == site.OwnerId && follow.FollowerId == current)));

    private static IQueryable<PlacementAnnouncement> LatestAnnouncements(AppDbContext db, string current)
    {
        var announcements = FollowedAnnouncements(db, current);
        return announcements.Where(item => item.Id == announcements.Where(other => other.PlacementId == item.PlacementId)
            .OrderByDescending(other => other.CreatedAtUtc).ThenByDescending(other => other.Id)
            .Select(other => other.Id).FirstOrDefault());
    }

    private static async Task<IResult> ListAnnouncements(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var latest = LatestAnnouncements(db, Owner(user));
        return Results.Ok(await (from item in latest
            join site in db.Placements on item.PlacementId equals site.Id
            orderby item.CreatedAtUtc descending, item.Id
            select new { site.Id, site.Title, site.City, site.Format, site.PriceKzt, item.CreatedAtUtc })
            .Take(50).ToListAsync(ct));
    }

    private static async Task<IResult> ListFeed(string? author, string? q, string? type, string? format,
        AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        var following = db.Follows.Where(item => item.FollowerId == current);
        var posts = new List<SubscriptionPost>();
        if (type is null or "" or "placement")
        {
            var placements = from item in LatestAnnouncements(db, current)
                join site in db.Placements on item.PlacementId equals site.Id
                where (string.IsNullOrEmpty(author) || site.OwnerId == author) &&
                    (string.IsNullOrEmpty(format) || site.Format == format)
                select new SubscriptionPost(site.Id, "placement", site.OwnerId, site.Title, site.Description,
                    site.City, site.Format, site.PriceKzt, item.CreatedAtUtc);
            posts.AddRange(await placements.ToListAsync(ct));
        }
        if (type is null or "" or "request")
        {
            var requests = OpenRequests.Visible(db, current).Where(item => following.Any(follow => follow.AuthorId == item.OwnerId));
            if (!string.IsNullOrEmpty(author)) requests = requests.Where(item => item.OwnerId == author);
            if (!string.IsNullOrEmpty(format)) requests = requests.Where(item => item.Format == format);
            posts.AddRange(await requests.Select(item => new SubscriptionPost(item.Id, "request", item.OwnerId,
                item.Title, item.Description, item.City, item.Format, item.BudgetKzt, item.PublishedAtUtc!.Value)).ToListAsync(ct));
        }
        var search = q?.Trim();
        return Results.Ok(posts.Where(item => string.IsNullOrEmpty(search) ||
                item.Title.Contains(search, StringComparison.OrdinalIgnoreCase) ||
                item.Description?.Contains(search, StringComparison.OrdinalIgnoreCase) == true)
            .OrderByDescending(item => item.CreatedAtUtc).ThenBy(item => item.Id).Take(50)
            .Select(item => item with { CreatedAtUtc = DateTime.SpecifyKind(item.CreatedAtUtc, DateTimeKind.Utc) }));
    }

    private sealed record SubscriptionPost(Guid Id, string Kind, string OwnerId, string Title, string? Description,
        string? City, string? Format, long? PriceKzt, DateTime CreatedAtUtc);

    private static async Task<IResult> Follow(string author, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        if (author == current) return Results.BadRequest(new { message = "На свой профиль подписаться нельзя." });
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (!await db.Users.AnyAsync(item => item.Id == author, ct)) return Missing();
        if (await db.Follows.AnyAsync(item => item.AuthorId == author && item.FollowerId == current, ct))
            return Results.NoContent();
        db.Follows.Add(new UserFollow { AuthorId = author, FollowerId = current });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Unfollow(string author, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        await db.Follows.Where(item => item.AuthorId == author && item.FollowerId == current).ExecuteDeleteAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Announce(Guid id, AnnounceInput input, AppDbContext db,
        ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        if (input.EventId == Guid.Empty) return Results.BadRequest(new { message = "Подтвердите отправку уведомления." });
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (!await db.Placements.AnyAsync(site => site.Id == id && site.OwnerId == current &&
            site.IsPublished && !site.IsArchived && site.DeletedAtUtc == null, ct)) return Missing();
        var existing = await db.Set<PlacementAnnouncement>().FindAsync([input.EventId], ct);
        if (existing is not null) return existing.PlacementId == id ? Results.NoContent() : Results.Conflict();

        db.Add(new PlacementAnnouncement { Id = input.EventId, PlacementId = id, CreatedAtUtc = DateTime.UtcNow });
        await NotifyFollowers(db, current, "placement-free", id, "availability:" + input.EventId, ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> ListNotifications(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        var items = await db.Notifications.Where(item => item.RecipientId == current)
            .OrderByDescending(item => item.Id).Take(100)
            .Select(item => new { item.Id, item.Kind, item.TargetId, item.IsRead, item.CreatedAtUtc }).ToListAsync(ct);
        return Results.Ok(items.Select(item => new
        {
            item.Id, item.Kind, item.TargetId, item.IsRead, CreatedAtUtc = DateTime.SpecifyKind(item.CreatedAtUtc, DateTimeKind.Utc)
        }));
    }

    private static async Task<IResult> MarkRead(long id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        var count = await db.Notifications.Where(item => item.Id == id && item.RecipientId == current)
            .ExecuteUpdateAsync(set => set.SetProperty(item => item.IsRead, true), ct);
        return count == 1 ? Results.NoContent() : Missing();
    }

    internal static async Task NotifyFollowers(AppDbContext db, string author, string kind, Guid target, string key, CancellationToken ct)
    {
        var recipients = await db.Follows.Where(item => item.AuthorId == author).Select(item => item.FollowerId).ToListAsync(ct);
        foreach (var recipient in recipients) Notify(db, recipient, kind, target, key);
    }

    internal static void Notify(AppDbContext db, string recipient, string kind, Guid target, string key) =>
        db.Notifications.Add(new WorkspaceNotification
        {
            RecipientId = recipient, Kind = kind, TargetId = target, EventKey = key, CreatedAtUtc = DateTime.UtcNow
        });

    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Missing() => Results.NotFound(new { message = "Запись не найдена или доступ к ней закрыт." });
    private sealed record AnnounceInput(Guid EventId);
}
