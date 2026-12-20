// Пользовательские жалобы и управление личными блокировками через API.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;
using static ADBridge.Api.Workspace.ModerationAccess;

namespace ADBridge.Api.Workspace;

internal static class ReportEndpoints
{
    private static readonly string[] Reasons = ["spam", "fraud", "inappropriate", "other"];

    public static void MapReportReads(this RouteGroupBuilder group) =>
        group.MapGet("/reports/mine", async (AppDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
            Results.Ok(await db.ModerationReports.AsNoTracking().Where(item => item.ReporterId == Owner(user))
                .OrderByDescending(item => item.CreatedAtUtc).Select(item => new
                {
                    item.Id, item.TargetKind, item.TargetId, item.TargetTitle, item.Reason, item.Description,
                    item.Status, item.CreatedAtUtc, item.Resolution, item.UpdatedAtUtc
                }).ToListAsync(ct)));

    public static void MapReportWrites(this RouteGroupBuilder group)
    {
        group.MapPost("/reports", Create);
        group.MapPut("/blocks/{id}", Block);
        group.MapDelete("/blocks/{id}", Unblock);
    }

    // Проверяем существование и доступность объекта жалобы, исключаем жалобу на себя.
    private static async Task<IResult> Create(ReportInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        var description = input.Description?.Trim();
        if (!Reasons.Contains(input.Reason) || description?.Length > 1000 ||
            string.IsNullOrWhiteSpace(input.TargetId) || input.TargetId.Length > 120)
            return Results.BadRequest(new { message = "Выберите причину. Описание — до 1000 символов." });

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        ReportTarget? target = null;
        if (input.TargetKind == "profile")
            target = await db.Users.Where(item => item.Id == input.TargetId)
                .Select(item => new ReportTarget(item.Id, item.Name)).SingleOrDefaultAsync(ct);
        else if (Guid.TryParse(input.TargetId, out var recordId))
        {
            if (input.TargetKind == "placement")
                target = await db.Placements.Where(item => item.Id == recordId && item.IsPublished &&
                    !item.IsArchived && item.DeletedAtUtc == null)
                    .Select(item => new ReportTarget(item.OwnerId, item.Title)).SingleOrDefaultAsync(ct);
            else if (input.TargetKind == "request")
                target = await OpenRequests.Visible(db, current).Where(item => item.Id == recordId)
                    .Select(item => new ReportTarget(item.OwnerId, item.Title)).SingleOrDefaultAsync(ct);
        }
        if (target is null) return Results.NotFound(new { message = "Объект жалобы недоступен." });
        if (target.OwnerId == current) return Results.BadRequest(new { message = "Нельзя пожаловаться на собственную запись." });
        var id = input.TargetKind == "profile" ? input.TargetId : Guid.Parse(input.TargetId).ToString();
        var existing = await db.ModerationReports.AnyAsync(item => item.ReporterId == current &&
            item.TargetKind == input.TargetKind && item.TargetId == id && (item.Status == "new" || item.Status == "review"), ct);
        if (existing) return Results.Conflict(new { message = "Жалоба на этот объект уже рассматривается." });
        var report = new ModerationReport
        {
            ReporterId = current, TargetKind = input.TargetKind!, TargetId = id, TargetOwnerId = target.OwnerId,
            TargetTitle = target.Title, Reason = input.Reason!, Description = string.IsNullOrEmpty(description) ? null : description
        };
        db.ModerationReports.Add(report);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.Created("/api/reports/mine", new { report.Id });
    }

    private static async Task<IResult> Block(string id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = Owner(user);
        if (id == current) return Results.BadRequest(new { message = "Нельзя заблокировать себя." });
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (!await db.Users.AnyAsync(item => item.Id == id, ct)) return Results.NotFound();
        if (!await db.UserBlocks.AnyAsync(item => item.BlockerId == current && item.BlockedId == id, ct))
        {
            db.UserBlocks.Add(new UserBlock { BlockerId = current, BlockedId = id });
            await db.SaveChangesAsync(ct);
        }
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Unblock(string id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        await db.UserBlocks.Where(item => item.BlockerId == Owner(user) && item.BlockedId == id).ExecuteDeleteAsync(ct);
        return Results.NoContent();
    }

    private sealed record ReportTarget(string OwnerId, string Title);
    private sealed record ReportInput(string? TargetKind, string? TargetId, string? Reason, string? Description);
}
