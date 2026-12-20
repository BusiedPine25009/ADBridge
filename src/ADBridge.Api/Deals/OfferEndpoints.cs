// Предложения и отклики: создание, согласование условий, принятие, переход к сделке и список сделок.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static class TradingEndpoints
{
    private const string Pending = "pending";
    private const string Accepted = "accepted";
    private const string Declined = "declined";
    private const string Withdrawn = "withdrawn";

    public static void MapTradingReads(this RouteGroupBuilder group)
    {
        group.MapGet("/offers", ListOffers);
        group.MapGet("/offers/pending-count", async (AppDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        {
            var current = UserId(user);
            return Results.Ok(new { count = await db.PlacementOffers.CountAsync(item =>
                (item.PublisherInitiated ? item.AdvertiserId : item.PublisherId) == current && item.Status == Pending, ct) });
        });
        group.MapGet("/deals", ListDeals);
    }

    public static void MapTradingWrites(this RouteGroupBuilder group)
    {
        group.MapPost("/offers", CreateOffer);
        group.MapPost("/offers/response", CreateResponse);
        group.MapPost("/offers/{id:guid}/{decision}", DecideOffer);
    }

    private static async Task<IResult> ListOffers(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        var items = await db.PlacementOffers.AsNoTracking()
            .Where(item => item.AdvertiserId == current || item.PublisherId == current)
            .OrderByDescending(item => item.CreatedAtUtc).ThenBy(item => item.Id)
            .Select(item => new
            {
                item.Id, item.PlacementTitle, item.AmountKzt, item.StartDate, item.EndDate, item.Comment, item.Status,
                Incoming = (item.PublisherInitiated ? item.AdvertiserId : item.PublisherId) == current,
                item.PublisherInitiated,
                RequestId = item.AdvertiserId == current && db.AdRequests.Any(request => request.Id == item.RequestId &&
                    request.DeletedAtUtc == null) ? (Guid?)item.RequestId : null,
                PlacementId = db.Placements.Any(placement => placement.Id == item.PlacementId &&
                    placement.DeletedAtUtc == null && (placement.IsPublished || placement.OwnerId == current)) ? (Guid?)item.PlacementId : null
            }).ToListAsync(ct);
        return Results.Ok(items);
    }

    private static async Task<IResult> ListDeals(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        var items = await db.PlacementDeals.AsNoTracking()
            .Where(item => item.Offer.AdvertiserId == current || item.Offer.PublisherId == current)
            .OrderByDescending(item => item.AcceptedAtUtc).ThenBy(item => item.Id)
            .Select(item => new
            {
                item.Id, item.PlacementTitle, item.AmountKzt, item.StartDate, item.EndDate, item.Comment,
                Incoming = item.Offer.PublisherId == current,
                Completed = item.CompletedAtUtc != null,
                Cancelled = item.CancelledAtUtc != null,
                AwaitingReview = item.CancelledAtUtc == null && db.DealSubmissions.Any(submission => submission.DealId == item.Id && submission.Decision == null),
                Unread = db.DealMessages.Count(message => message.DealId == item.Id && message.SenderId != current
                    && message.Id > (item.Offer.PublisherId == current ? item.PublisherReadThrough : item.AdvertiserReadThrough)),
                RequestId = item.Offer.AdvertiserId == current && db.AdRequests.Any(request => request.Id == item.Offer.RequestId &&
                    request.DeletedAtUtc == null) ? (Guid?)item.Offer.RequestId : null,
                PlacementId = db.Placements.Any(placement => placement.Id == item.Offer.PlacementId &&
                    placement.DeletedAtUtc == null && (placement.IsPublished || placement.OwnerId == current)) ? (Guid?)item.Offer.PlacementId : null
            }).ToListAsync(ct);
        return Results.Ok(items);
    }

    private static Task<IResult> CreateOffer(OfferInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        Create(input, false, db, user, ct);

    private static Task<IResult> CreateResponse(OfferInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct) =>
        Create(input, true, db, user, ct);

    // Заявка и площадка проверяются на принадлежность и доступность в одной транзакции.
    private static async Task<IResult> Create(OfferInput input, bool response, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        if (input.AmountKzt is not (>= 1 and <= 9_007_199_254_740_991))
            errors["amountKzt"] = ["Укажите целую положительную сумму в тенге (до 9 007 199 254 740 991)."];
        if (input.StartDate is null || input.EndDate is null || input.EndDate < input.StartDate)
            errors["period"] = ["Укажите обе даты. Дата окончания должна быть не раньше даты начала."];
        var comment = input.Comment?.Trim();
        if (comment?.Length > 2000) errors["comment"] = ["Комментарий должен содержать до 2000 символов."];
        if (errors.Count > 0) return Results.ValidationProblem(errors);

        var current = UserId(user);
        // SQLite serializes writers. Keep the eligibility reads and the write in the same transaction.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var requests = response ? OpenRequests.Visible(db, current)
            : db.AdRequests.Where(item => item.OwnerId == current && item.DeletedAtUtc == null);
        var request = await requests.AsNoTracking().SingleOrDefaultAsync(item => item.Id == input.RequestId, ct);
        if (request is null) return Missing();
        var placement = await db.Placements.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == input.PlacementId && item.IsPublished && !item.IsArchived && item.DeletedAtUtc == null &&
                (!response || item.OwnerId == current), ct);
        if (placement is null) return Missing();
        if (request.ModerationReason is not null) return ModerationAccess.PublicationDenied();
        if (await ModerationAccess.Blocked(db, request.OwnerId, placement.OwnerId, ct))
            return ModerationAccess.InteractionDenied();
        if (request.IsCancelled || request.IsArchived) return Conflict("Заявка отменена или архивирована.");
        if (request.OwnerId == placement.OwnerId)
            return Conflict(response ? "Нельзя откликнуться на собственную заявку." : "Нельзя отправить предложение на свою площадку.");
        if (await db.PlacementOffers.AnyAsync(item => item.RequestId == request.Id
            && item.PlacementId == placement.Id && item.Status == Pending, ct))
            return Conflict("Предложение по этой заявке и площадке уже ожидает ответа.");

        var offer = new PlacementOffer
        {
            RequestId = request.Id, PlacementId = placement.Id, AdvertiserId = request.OwnerId, PublisherInitiated = response,
            PublisherId = placement.OwnerId, PlacementTitle = placement.Title,
            AmountKzt = input.AmountKzt!.Value, StartDate = input.StartDate!.Value, EndDate = input.EndDate!.Value,
            Comment = string.IsNullOrEmpty(comment) ? null : comment, CreatedAtUtc = DateTime.UtcNow
        };
        db.PlacementOffers.Add(offer);
        SocialEndpoints.Notify(db, offer.RecipientId, response ? "response" : "offer", offer.Id, "offer:" + offer.Id);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.Created("/offers", new { offer.Id });
    }

    // Только адресат может принять или отклонить предложение, отправитель — отозвать. Принятие создаёт сделку.
    private static async Task<IResult> DecideOffer(
        Guid id, string decision, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var status = decision switch
        {
            "accept" => Accepted,
            "decline" => Declined,
            "withdraw" => Withdrawn,
            _ => null
        };
        if (status is null) return Missing();

        var current = UserId(user);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var offer = await db.PlacementOffers.SingleOrDefaultAsync(item => item.Id == id, ct);
        if (offer is null || current != (status == Withdrawn ? offer.SenderId : offer.RecipientId)) return Missing();
        if (offer.Status == status) return Results.NoContent();
        if (offer.Status != Pending) return Conflict("Это предложение уже обработано.");

        if (status == Accepted)
        {
            if (await ModerationAccess.Blocked(db, offer.AdvertiserId, offer.PublisherId, ct))
                return ModerationAccess.InteractionDenied();
            var active = await db.AdRequests.AnyAsync(item => item.Id == offer.RequestId &&
                item.OwnerId == offer.AdvertiserId && item.ModerationReason == null && !item.IsCancelled && !item.IsArchived && item.DeletedAtUtc == null, ct);
            var published = await db.Placements.AnyAsync(item => item.Id == offer.PlacementId &&
                item.OwnerId == offer.PublisherId && item.IsPublished && !item.IsArchived && item.DeletedAtUtc == null, ct);
            if (!active || !published) return Conflict("Заявка или площадка больше не доступна.");

            db.PlacementDeals.Add(new PlacementDeal
            {
                Id = offer.Id, Offer = offer, PlacementTitle = offer.PlacementTitle,
                AmountKzt = offer.AmountKzt, StartDate = offer.StartDate, EndDate = offer.EndDate,
                Comment = offer.Comment, AcceptedAtUtc = DateTime.UtcNow
            });
            DealEndpoints.AddSystemMessage(db, offer.Id, current, "Новая сделка согласована", DateTime.UtcNow);
        }
        offer.Status = status;
        var notify = status == Withdrawn ? offer.RecipientId : offer.SenderId;
        SocialEndpoints.Notify(db, notify, status, offer.Id, "decision:" + offer.Id);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static IResult Conflict(string message) => Results.Conflict(new { message });
    private static IResult Missing() => Results.NotFound(new { message = "Запись не найдена или недоступна." });
    private static string UserId(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;

    private sealed record OfferInput(Guid RequestId, Guid PlacementId, long? AmountKzt,
        DateOnly? StartDate, DateOnly? EndDate, string? Comment);
}
