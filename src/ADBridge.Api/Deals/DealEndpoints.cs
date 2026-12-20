// Карточка сделки, отмена, сдача работы, приёмка, доработка и отзывы.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static partial class DealEndpoints
{
    public static void MapDealReads(this RouteGroupBuilder group)
    {
        group.MapGet("/deals/{id:guid}", GetDeal);
        group.MapGet("/chats", ListChats);
        group.MapGet("/chats/{id:guid}/work", ChatWork);
        group.MapGet("/chat-files/{id:guid}", ChatFiles.Download);
        group.MapGet("/deals/{id:guid}/messages", ListMessages);
    }

    public static void MapDealWrites(this RouteGroupBuilder group)
    {
        group.MapPost("/deals/{id:guid}/messages", SendMessage).WithMetadata(ChatFiles.RequestLimit);
        group.MapPut("/deals/{id:guid}/read", MarkRead);
        group.MapPost("/deals/{id:guid}/cancel", Cancel);
        group.MapPost("/deals/{id:guid}/submissions", Submit).WithMetadata(SharedPhotoEndpoints.DealRequestLimit);
        group.MapPut("/deals/{id:guid}/submissions/{submissionId:guid}/decision", Decide);
        group.MapPost("/deals/{id:guid}/review", Review);
    }

    // Основная проверка прав: сделка доступна её рекламодателю или владельцу площадки.
    private static IQueryable<PlacementDeal> ForMember(AppDbContext db, Guid id, string current) =>
        db.PlacementDeals.Where(deal => deal.Id == id &&
            (deal.Offer.AdvertiserId == current || deal.Offer.PublisherId == current));

    private static async Task<IResult> Cancel(Guid id, CancelInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var reason = Clean(input.Reason);
        if (reason is null || reason.Length > 600) return Bad("Укажите причину отмены до 600 символов.");
        var current = UserId(user);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var deal = await ForMember(db, id, current).Include(item => item.Offer).SingleOrDefaultAsync(ct);
        if (deal is null) return Missing();
        if (deal.CompletedAtUtc != null) return Conflict("Завершённую сделку отменить нельзя.");
        if (deal.CancelledAtUtc != null) return Results.NoContent();

        var now = DateTime.UtcNow;
        deal.CancelledAtUtc = now;
        deal.CancelledById = current;
        deal.CancellationReason = reason;
        AddSystemMessage(db, id, current, "Сделка отменена. Причина: " + reason, now);
        var recipient = deal.Offer.AdvertiserId == current ? deal.Offer.PublisherId : deal.Offer.AdvertiserId;
        SocialEndpoints.Notify(db, recipient, "deal-cancelled", id, "cancel-deal:" + id);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> GetDeal(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        var deal = await ForMember(db, id, current).AsNoTracking().Include(item => item.Offer).SingleOrDefaultAsync(ct);
        if (deal is null) return Missing();
        var incoming = deal.Offer.PublisherId == current;
        var partnerId = incoming ? deal.Offer.AdvertiserId : deal.Offer.PublisherId;
        var partner = await db.Users.Where(item => item.Id == partnerId)
            .Select(item => new { item.Id, item.Name }).SingleOrDefaultAsync(ct);
        var submissions = await db.DealSubmissions.AsNoTracking().Where(item => item.DealId == id)
            .Include(item => item.ExtraPhotos).OrderBy(item => item.SubmittedAtUtc).ThenBy(item => item.Id).ToListAsync(ct);
        var review = await db.DealReviews.AsNoTracking()
            .Where(item => item.DealId == id && item.AuthorId == current)
            .Select(item => new { item.Rating, item.Text }).SingleOrDefaultAsync(ct);

        var placementDeleted = await db.Placements.AnyAsync(item => item.Id == deal.Offer.PlacementId && item.DeletedAtUtc != null, ct);
        var requestDeleted = await db.AdRequests.AnyAsync(item => item.Id == deal.Offer.RequestId && item.DeletedAtUtc != null, ct);

        return Results.Ok(new
        {
            deal.Id, deal.PlacementTitle, deal.AmountKzt, deal.StartDate, deal.EndDate, deal.Comment,
            incoming, partner, completed = deal.CompletedAtUtc != null,
            acceptedAt = Utc(deal.AcceptedAtUtc),
            cancelledAt = deal.CancelledAtUtc is { } cancelledAt ? Utc(cancelledAt) : (DateTime?)null,
            deal.CancellationReason, cancelledByMe = deal.CancelledById == current,
            placementDeleted, requestDeleted,
            submissions = submissions.Select(SubmissionView),
            review
        });
    }

    private static object SubmissionView(DealSubmission item) => new
    {
        item.Id, item.PhotoId, item.Link, item.Comment, item.Decision, item.Feedback,
        photoIds = (item.PhotoId is { } photo ? new[] { photo } : Array.Empty<Guid>())
            .Concat(item.ExtraPhotos.OrderBy(extra => extra.Position).Select(extra => extra.PhotoId)).ToArray(),
        submittedAt = Utc(item.SubmittedAtUtc),
        decidedAt = item.DecidedAtUtc is { } decided ? Utc(decided) : (DateTime?)null
    };

    // Проверяем роль исполнителя, состояние сделки и вложения, затем сохраняем результат.
    private static async Task<IResult> Submit(Guid id, HttpRequest request, AppDbContext db, PhotoStorage storage,
        ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        var publisherDeals = ForMember(db, id, current).Where(item => item.Offer.PublisherId == current);
        if (!await publisherDeals.AnyAsync(ct)) return Missing();
        var form = await SharedPhotoEndpoints.ReadForm(request, ct);
        if (form is null) return Bad("Не удалось прочитать результат.");
        var files = form.Files.GetFiles("photo");
        if (files.Count != form.Files.Count || files.Count > PhotoStorage.MaxPhotos)
            return Bad("Прикрепите до пяти фотографий.");
        var photos = new List<(IFormFile File, string ContentType)>();
        foreach (var file in files)
        {
            var type = PhotoStorage.ReadContentType(file);
            if (type is null) return Bad("Выберите фотографии JPG, PNG или WebP до 5 МБ и до 36 Мп.");
            photos.Add((file, type));
        }
        var link = Clean(form["link"].ToString());
        var comment = Clean(form["comment"].ToString());
        if (!Guid.TryParse(form["submissionId"].ToString(), out var submissionId) || submissionId == Guid.Empty)
            return Bad("Не удалось определить отправку. Обновите страницу.");
        if (link is not null && (link.Length > 2000 || !Uri.TryCreate(link, UriKind.Absolute, out var parsed) ||
            parsed.Scheme is not ("http" or "https") || string.IsNullOrEmpty(parsed.Host)))
            return Bad("Введите ссылку, которая начинается с http:// или https://.");
        if (photos.Count == 0 && link is null) return Bad("Добавьте фотографию или ссылку.");
        if (comment?.Length > 1000) return Bad("Комментарий должен содержать до 1000 символов.");

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var deal = await publisherDeals.Include(item => item.Offer).SingleOrDefaultAsync(ct);
        if (deal is null) return Missing();
        var existing = await db.DealSubmissions.AsNoTracking().SingleOrDefaultAsync(item => item.Id == submissionId, ct);
        if (existing is not null) return existing.DealId == id ? Results.NoContent() : Conflict("Отправка уже существует.");
        if (deal.CancelledAtUtc is not null) return Conflict("Сделка отменена.");
        if (deal.CompletedAtUtc is not null) return Conflict("Сделка уже завершена.");
        if (await db.DealSubmissions.AnyAsync(item => item.DealId == id && item.Decision == null, ct))
            return Conflict("Результат уже ожидает проверки.");

        var now = DateTime.UtcNow;
        await SharedPhotoEndpoints.SaveManyAsync(db, storage, photos, saved =>
        {
            var submission = new DealSubmission
            {
                Id = submissionId, DealId = id, Photo = saved.FirstOrDefault(), Link = link, Comment = comment, SubmittedAtUtc = now
            };
            for (var position = 1; position < saved.Count; position++)
                submission.ExtraPhotos.Add(new DealSubmissionPhoto { Photo = saved[position], Position = position });
            db.DealSubmissions.Add(submission);
            AddSystemMessage(db, id, current, "Исполнитель отправил результат на проверку.", now);
            SocialEndpoints.Notify(db, deal.Offer.AdvertiserId, "deal-submitted", id, "submission:" + submissionId);
        }, transaction, ct);
        return Results.NoContent();
    }

    // Рекламодатель принимает результат или возвращает его с пояснением; принятие завершает сделку.
    private static async Task<IResult> Decide(Guid id, Guid submissionId, DecisionInput input, AppDbContext db,
        ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        var feedback = Clean(input.Feedback);
        if (input.Decision is not ("accepted" or "revision") || feedback?.Length > 1000 ||
            (input.Decision == "revision" && feedback is null))
            return Bad("Для возврата на доработку укажите пояснение до 1000 символов.");

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var deal = await ForMember(db, id, current).Include(item => item.Offer)
            .SingleOrDefaultAsync(item => item.Offer.AdvertiserId == current, ct);
        if (deal is null) return Missing();
        var submission = await db.DealSubmissions.SingleOrDefaultAsync(item => item.DealId == id && item.Id == submissionId, ct);
        if (submission is null) return Missing();
        if (submission.Decision == input.Decision && submission.Feedback == feedback) return Results.NoContent();
        if (deal.CancelledAtUtc is not null) return Conflict("Сделка отменена.");
        if (submission.Decision is not null || deal.CompletedAtUtc is not null)
            return Conflict("По этой отправке уже принято решение.");
        var now = DateTime.UtcNow;
        submission.Decision = input.Decision;
        submission.Feedback = feedback;
        submission.DecidedAtUtc = now;
        var accepted = input.Decision == "accepted";
        if (accepted) deal.CompletedAtUtc = now;
        AddSystemMessage(db, id, current, accepted ? "Сделка успешно завершена." : "Рекламодатель вернул работу на доработку.", now);
        SocialEndpoints.Notify(db, deal.Offer.PublisherId, accepted ? "deal-completed" : "deal-revision", id, "submission-decision:" + submissionId);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    // После завершения сделки каждый участник может сохранить свою оценку партнёру.
    private static async Task<IResult> Review(Guid id, ReviewInput input, AppDbContext db,
        ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        var text = Clean(input.Text);
        if (input.Rating is < 1 or > 5 || text is null || text.Length > 600)
            return Bad("Выберите оценку от 1 до 5 и напишите отзыв до 600 символов.");

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var deal = await ForMember(db, id, current).Include(item => item.Offer).SingleOrDefaultAsync(ct);
        if (deal is null) return Missing();
        if (deal.CompletedAtUtc is null || deal.CancelledAtUtc is not null) return Conflict("Отзывы доступны после завершения сделки.");
        var existing = await db.DealReviews.FindAsync([id, current], ct);
        if (existing is not null)
            return existing.Rating == input.Rating && existing.Text == text
                ? Results.NoContent() : Conflict("Ваш отзыв по этой сделке уже сохранён.");

        db.DealReviews.Add(new DealReview
        {
            DealId = id, AuthorId = current,
            RecipientId = deal.Offer.AdvertiserId == current ? deal.Offer.PublisherId : deal.Offer.AdvertiserId,
            Rating = input.Rating, Text = text, CreatedAtUtc = DateTime.UtcNow
        });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();
    private static DateTime Utc(DateTime time) => DateTime.SpecifyKind(time, DateTimeKind.Utc);
    private static string UserId(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Missing() => Results.NotFound(new { message = "Сделка или запись недоступна." });
    private static IResult Bad(string message) => Results.BadRequest(new { message });
    private static IResult Conflict(string message) => Results.Conflict(new { message });

    private sealed record CancelInput(string? Reason);
    private sealed record DecisionInput(string? Decision, string? Feedback);
    private sealed record ReviewInput(int Rating, string? Text);
}
