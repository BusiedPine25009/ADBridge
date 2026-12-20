// API администратора: сводка, списки, ограничения аккаунтов, жалобы и журнал действий.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;
using static ADBridge.Api.Workspace.ModerationAccess;

namespace ADBridge.Api.Workspace;

internal static class AdminEndpoints
{
    private const int PageSize = 50;

    public static void MapModerationReads(this RouteGroupBuilder group)
    {
        group.MapGet("/overview", Overview);
        group.MapGet("/users", Users);
        group.MapGet("/users/{id}", User);
        group.MapGet("/reports", Reports);
        group.MapGet("/placements", Placements);
        group.MapGet("/requests", Requests);
        group.MapGet("/deals", Deals);
        group.MapGet("/audit", Audit);
    }

    public static void MapModerationWrites(this RouteGroupBuilder group)
    {
        group.MapPut("/users/{id}/restriction", Restrict);
        group.MapPost("/users/{id}/release", Release);
        group.MapPost("/reports/{id:guid}/decision", Decide);
        group.MapPost("/publications/{kind}/{id:guid}/hide", Hide);
    }

    private static async Task<IResult> Overview(AppDbContext db, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        return Results.Ok(new
        {
            users = await db.Users.CountAsync(ct),
            restricted = await db.Users.CountAsync(item => item.RestrictionReason != null &&
                (item.RestrictedUntilUtc == null || item.RestrictedUntilUtc > now), ct),
            reports = await db.ModerationReports.CountAsync(item => item.Status == "new" || item.Status == "review", ct),
            placements = await db.Placements.CountAsync(item => item.IsPublished && !item.IsArchived && item.DeletedAtUtc == null && item.ModerationReason == null, ct),
            requests = await db.AdRequests.CountAsync(item => item.PublishedAtUtc != null && !item.IsCancelled && !item.IsArchived && item.DeletedAtUtc == null && item.ModerationReason == null, ct),
            deals = await db.PlacementDeals.CountAsync(item => item.CompletedAtUtc == null && item.CancelledAtUtc == null, ct),
            actions = await db.ModerationActions.CountAsync(ct),
            support = await db.SupportTickets.CountAsync(item => item.Status == "new" || item.Status == "review" || item.Status == "waiting", ct)
        });
    }

    private static IQueryable<AdminUser> UserQuery(AppDbContext db, string? id = null)
    {
        var now = DateTime.UtcNow;
        return db.Users.AsNoTracking().Where(item => id == null || item.Id == id).Select(item => new AdminUser(item.Id, item.Name, item.Email, item.ProfileDescription, item.ProfileCity, item.AvatarId,
            db.UserRoles.Any(link => link.UserId == item.Id && db.Roles.Any(role => role.Id == link.RoleId && role.NormalizedName == "ADMIN")),
            item.RestrictionReason != null && (item.RestrictedUntilUtc == null || item.RestrictedUntilUtc > now),
            item.RestrictionReason, item.RestrictedUntilUtc,
            db.ModerationReports.Count(report => report.TargetOwnerId == item.Id),
            db.ModerationReports.Count(report => report.ReporterId == item.Id)));
    }

    private static async Task<IResult> Users(string? q, string? status, string? role, int? page, AppDbContext db, CancellationToken ct)
    {
        var items = (await UserQuery(db).ToListAsync(ct)).OrderBy(item => item.Name).ThenBy(item => item.Id);
        return Page(items.Where(item => Has(q, item.Name, item.Email, item.Id) &&
            (string.IsNullOrEmpty(status) || status == (item.Restricted ? "restricted" : "active")) &&
            (string.IsNullOrEmpty(role) || role == (item.IsAdmin ? "admin" : "user"))), page);
    }

    private static async Task<IResult> User(string id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var account = (await UserQuery(db, id).ToListAsync(ct)).SingleOrDefault();
        if (account is null) return Missing();
        var placements = (await PlacementQuery(db, id).ToListAsync(ct)).Where(item => item.Status == "published");
        var requests = await RequestQuery(db, id).ToListAsync(ct);
        var reports = await db.ModerationReports.Where(item => item.TargetOwnerId == id)
            .GroupBy(item => item.Status).Select(group => new { status = group.Key, count = group.Count() }).ToListAsync(ct);
        return Results.Ok(new { account, placements, requests, reports, canRestrict = id != Owner(user) });
    }

    private static async Task<IResult> Reports(string? q, string? status, int? page, AppDbContext db, CancellationToken ct)
    {
        var items = await db.ModerationReports.AsNoTracking().OrderByDescending(item => item.CreatedAtUtc)
            .Select(item => new
            {
                item.Id, item.ReporterId, Reporter = db.Users.Where(user => user.Id == item.ReporterId).Select(user => user.Name).FirstOrDefault(),
                item.TargetKind, item.TargetId, item.TargetOwnerId, item.TargetTitle, item.Reason, item.Description,
                item.Status, item.CreatedAtUtc, item.Resolution, item.ModeratorId, item.UpdatedAtUtc
            }).ToListAsync(ct);
        return Page(items.Where(item => Has(q, item.Id.ToString(), item.Reporter, item.TargetTitle, item.TargetId) &&
            (status == "open" ? item.Status is "new" or "review" : Matches(status, item.Status))), page);
    }

    private static IQueryable<Publication> PlacementQuery(AppDbContext db, string? owner = null) => db.Placements.AsNoTracking().Where(item => owner == null || item.OwnerId == owner)
        .Select(item => new Publication(item.Id, item.OwnerId, item.Title, item.Description, item.City, item.Format, item.PriceKzt,
            item.DeletedAtUtc != null ? "deleted" : item.IsArchived ? "archived" : item.ModerationReason != null ? "hidden" :
            item.IsPublished ? "published" : "private", item.ModerationReason));

    private static IQueryable<Publication> RequestQuery(AppDbContext db, string? owner = null) => db.AdRequests.AsNoTracking().Where(item => owner == null || item.OwnerId == owner)
        .Select(item => new Publication(item.Id, item.OwnerId, item.Title, item.Description, item.City, item.Format, item.BudgetKzt,
            item.DeletedAtUtc != null ? "deleted" : item.IsArchived ? "archived" : item.ModerationReason != null ? "hidden" :
            item.IsCancelled ? "cancelled" : item.PublishedAtUtc != null ? "published" : "private", item.ModerationReason));

    private static async Task<IResult> Placements(string? q, string? status, string? format, int? page, AppDbContext db, CancellationToken ct) =>
        Publications(await PlacementQuery(db).ToListAsync(ct), q, status, format, page);
    private static async Task<IResult> Requests(string? q, string? status, string? format, int? page, AppDbContext db, CancellationToken ct) =>
        Publications(await RequestQuery(db).ToListAsync(ct), q, status, format, page);

    private static IResult Publications(List<Publication> items, string? q, string? status, string? format, int? page) =>
        Page(items.Where(item => Has(q, item.Title, item.Id.ToString(), item.OwnerId, item.City) &&
            Matches(status, item.Status) && Matches(format, item.Format)).OrderBy(item => item.Title).ThenBy(item => item.Id), page);

    private static async Task<IResult> Deals(string? q, string? status, int? page, AppDbContext db, CancellationToken ct)
    {
        var items = await db.PlacementDeals.AsNoTracking().OrderByDescending(item => item.AcceptedAtUtc)
            .Select(item => new
            {
                item.Id, item.PlacementTitle, item.AmountKzt, item.StartDate, item.EndDate, item.AcceptedAtUtc,
                item.Offer.AdvertiserId, item.Offer.PublisherId, item.Offer.PlacementId, item.Offer.RequestId,
                Advertiser = db.Users.Where(user => user.Id == item.Offer.AdvertiserId).Select(user => user.Name).FirstOrDefault(),
                Publisher = db.Users.Where(user => user.Id == item.Offer.PublisherId).Select(user => user.Name).FirstOrDefault(),
                Status = item.CancelledAtUtc != null ? "cancelled" : item.CompletedAtUtc != null ? "completed" : "active"
            }).ToListAsync(ct);
        return Page(items.Where(item => Has(q, item.Id.ToString(), item.PlacementTitle, item.Advertiser, item.Publisher) &&
            Matches(status, item.Status)), page);
    }

    private static async Task<IResult> Audit(string? q, string? status, int? page, AppDbContext db, CancellationToken ct)
    {
        var items = await db.ModerationActions.AsNoTracking().OrderByDescending(item => item.Id).ToListAsync(ct);
        return Page(items.Where(item => Has(q, item.ModeratorId, item.TargetId, item.Reason) && Matches(status, item.Operation)), page);
    }

    // Ограничение аккаунта проверяет срок, причину и защиту действующих администраторов.
    private static async Task<IResult> Restrict(string id, RestrictionInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var moderator = Owner(user);
        var reason = Reason(input.Reason);
        var now = DateTime.UtcNow;
        var until = input.Until?.UtcDateTime;
        if (reason is null || (until is not null && until <= now)) return Bad("Укажите причину до 600 символов и будущий срок либо оставьте срок пустым.");
        if (id == moderator) return Bad("Нельзя ограничить собственный аккаунт.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var target = await db.Users.SingleOrDefaultAsync(item => item.Id == id, ct);
        if (target is null) return Missing();
        var activeAdmins = db.Users.Where(item => item.RestrictionReason == null ||
            (item.RestrictedUntilUtc != null && item.RestrictedUntilUtc <= now))
            .Where(item => db.UserRoles.Any(link => link.UserId == item.Id &&
                db.Roles.Any(role => role.Id == link.RoleId && role.NormalizedName == "ADMIN")));
        if (await activeAdmins.AnyAsync(item => item.Id == id, ct) &&
            !await activeAdmins.AnyAsync(item => item.Id != id, ct))
            return Bad("Нельзя ограничить последнего действующего администратора.");
        target.RestrictionReason = reason;
        target.RestrictedUntilUtc = until;
        Log(db, moderator, "profile", id, "restrict", reason);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Release(string id, ReasonInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var reason = Reason(input.Reason);
        if (reason is null) return Bad("Укажите причину до 600 символов.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var target = await db.Users.SingleOrDefaultAsync(item => item.Id == id, ct);
        if (target is null) return Missing();
        if (target.RestrictionReason is null) return Results.NoContent();
        target.RestrictionReason = null;
        target.RestrictedUntilUtc = null;
        Log(db, Owner(user), "profile", id, "release", reason);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    // Изменяем статус жалобы, при необходимости скрываем публикацию, записываем действие модератора.
    private static async Task<IResult> Decide(Guid id, DecisionInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var moderator = Owner(user);
        var reason = Reason(input.Comment);
        if (reason is null || input.Status is not ("review" or "resolved" or "rejected") ||
            (input.HidePublication && input.Status != "resolved"))
            return Bad("Выберите решение и укажите комментарий до 600 символов.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var report = await db.ModerationReports.SingleOrDefaultAsync(item => item.Id == id, ct);
        if (report is null) return Missing();
        if (report.Status == input.Status) return Results.NoContent();
        if (report.Status is "resolved" or "rejected") return Results.Conflict(new { message = "Жалоба уже закрыта." });
        if (input.HidePublication)
        {
            if (!Guid.TryParse(report.TargetId, out var targetId)) return Bad("Можно скрыть площадку или опубликованную заявку.");
            var error = await HidePublication(db, moderator, report.TargetKind, targetId, reason, ct);
            if (error is not null) return error;
        }
        report.Status = input.Status;
        report.ModeratorId = moderator;
        report.Resolution = reason;
        report.UpdatedAtUtc = DateTime.UtcNow;
        Log(db, moderator, "report", id.ToString(), "report-" + input.Status, reason);
        if (input.Status is "resolved" or "rejected")
            SocialEndpoints.Notify(db, report.ReporterId, "report-decided", id, "report:" + id);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Hide(string kind, Guid id, ReasonInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var reason = Reason(input.Reason);
        if (reason is null) return Bad("Укажите причину до 600 символов.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var error = await HidePublication(db, Owner(user), kind, id, reason, ct);
        if (error is not null) return error;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult?> HidePublication(AppDbContext db, string moderator, string kind, Guid id, string reason, CancellationToken ct)
    {
        string owner;
        if (kind == "placement")
        {
            var item = await db.Placements.SingleOrDefaultAsync(item => item.Id == id && item.IsPublished &&
                !item.IsArchived && item.DeletedAtUtc == null, ct);
            if (item is null) return Missing();
            owner = item.OwnerId;
            item.IsPublished = false;
            item.ModerationReason = reason;
        }
        else if (kind == "request")
        {
            var item = await db.AdRequests.SingleOrDefaultAsync(item => item.Id == id && item.PublishedAtUtc != null &&
                !item.IsCancelled && !item.IsArchived && item.DeletedAtUtc == null, ct);
            if (item is null) return Missing();
            owner = item.OwnerId;
            item.PublishedAtUtc = null;
            item.Audience = null;
            item.ModerationReason = reason;
        }
        else return Bad("Можно скрыть площадку или опубликованную заявку.");
        Log(db, moderator, kind, id.ToString(), "hide", reason);
        SocialEndpoints.Notify(db, owner, kind + "-moderated", id, "moderated:" + kind + ":" + id);
        return null;
    }

    // Запись журнала содержит модератора, объект, операцию и основание.
    private static void Log(AppDbContext db, string moderator, string kind, string id, string operation, string reason) =>
        db.ModerationActions.Add(new ModerationAction { ModeratorId = moderator, TargetKind = kind, TargetId = id, Operation = operation, Reason = reason });

    private static string? Reason(string? value) => value?.Trim() is { Length: > 0 and <= 600 } text ? text : null;
    private static bool Matches(string? filter, string? value) => string.IsNullOrEmpty(filter) || filter == value;
    private static bool Has(string? q, params string?[] fields) => SearchText.Matches(q, fields);
    private static IResult Page<T>(IEnumerable<T> values, int? page)
    {
        var all = values.ToArray();
        var number = Math.Clamp(page ?? 1, 1, Math.Max(1, (all.Length + PageSize - 1) / PageSize));
        return Results.Ok(new { items = all.Skip((number - 1) * PageSize).Take(PageSize), total = all.Length, page = number, pageSize = PageSize });
    }
    private static IResult Missing() => Results.NotFound(new { message = "Объект не найден или снят с публикации." });
    private static IResult Bad(string message) => Results.BadRequest(new { message });

    private sealed record AdminUser(string Id, string Name, string? Email, string? Description, string? City, Guid? AvatarId, bool IsAdmin, bool Restricted, string? RestrictionReason,
        DateTime? RestrictedUntilUtc, int ReportsReceived, int ReportsSent);
    private sealed record Publication(Guid Id, string OwnerId, string Title, string? Description, string? City, string? Format,
        long? Price, string Status, string? ModerationReason);
    private sealed record RestrictionInput(string? Reason, DateTimeOffset? Until);
    private sealed record ReasonInput(string? Reason);
    private sealed record DecisionInput(string? Status, string? Comment, bool HidePublication = false);
}
