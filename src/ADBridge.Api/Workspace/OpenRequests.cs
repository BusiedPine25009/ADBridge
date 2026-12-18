using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static class OpenRequests
{
    public static void MapOpenRequestReads(this RouteGroupBuilder group)
    {
        group.MapGet("/open-requests", List);
        group.MapGet("/open-requests/{id:guid}", Get);
    }

    public static void MapOpenRequestWrites(this RouteGroupBuilder group) =>
        group.MapPut("/ad-requests/{id:guid}/publication", Publish);

    public static IQueryable<AdRequest> Visible(AppDbContext db, string current) =>
        db.AdRequests.Where(item => item.PublishedAtUtc != null && !item.IsCancelled && !item.IsArchived &&
            item.DeletedAtUtc == null && (item.OwnerId == current || item.Audience == "all" ||
                (item.Audience == "followers" && db.Follows.Any(follow =>
                    follow.AuthorId == item.OwnerId && follow.FollowerId == current))));

    private static IQueryable<OpenRequestView> Project(IQueryable<AdRequest> query, string current) =>
        query.Select(item => new OpenRequestView(item.Id, item.Title, item.Description, item.City, item.Country, item.Format,
            item.BudgetKzt, item.StartDate, item.EndDate, item.PublishedAtUtc!.Value, item.OwnerId == current));

    private static async Task<IResult> List(string? q, string? city, string? format, string? sort,
        AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        var query = Visible(db, current).AsNoTracking();
        if (!string.IsNullOrWhiteSpace(format)) query = query.Where(item => item.Format == format);
        var ordered = sort == "oldest" ? query.OrderBy(item => item.PublishedAtUtc) : query.OrderByDescending(item => item.PublishedAtUtc);
        var items = await Project(ordered.ThenBy(item => item.Id), current).ToListAsync(ct);
        var needle = q?.Trim();
        var locality = city?.Trim();
        return Results.Ok(items.Where(item =>
            (string.IsNullOrEmpty(needle) || item.Title.Contains(needle, StringComparison.OrdinalIgnoreCase)) &&
            (string.IsNullOrEmpty(locality) || item.City?.Contains(locality, StringComparison.OrdinalIgnoreCase) == true)));
    }

    private static async Task<IResult> Get(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        var item = await Project(Visible(db, current).Where(item => item.Id == id), current).SingleOrDefaultAsync(ct);
        return item is null ? Missing() : Results.Ok(item);
    }

    private static async Task<IResult> Publish(Guid id, Publication input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        if (input.Audience is not (null or "all" or "followers"))
            return Results.BadRequest(new { message = "Выберите аудиторию публикации." });
        var current = Owner(user);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var item = await db.AdRequests.SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == current &&
            !item.IsCancelled && !item.IsArchived && item.DeletedAtUtc == null, ct);
        if (item is null) return Missing();
        if (input.Audience is not null && item.ModerationReason is not null) return ModerationAccess.PublicationDenied();
        if (item.Audience == input.Audience) return Results.NoContent();
        var wasPrivate = item.Audience is null;
        item.Audience = input.Audience;
        item.PublishedAtUtc = input.Audience is null ? null : DateTime.UtcNow;
        if (wasPrivate && input.Audience is not null)
            await SocialEndpoints.NotifyFollowers(db, current, "request-published", id,
                "request:" + id + ":" + Guid.NewGuid(), ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Missing() => Results.NotFound(new { message = "Публикация недоступна или снята." });

    private sealed record Publication(string? Audience);
    private sealed record OpenRequestView(Guid Id, string Title, string? Description, string? City, string? Country,
        string? Format, long? BudgetKzt, DateOnly? StartDate, DateOnly? EndDate, DateTime PublishedAtUtc, bool IsMine);
}
