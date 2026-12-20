// Объединённая переписка участников, пагинация истории, отправка и отметка прочтения; часть DealEndpoints.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static partial class DealEndpoints
{
    // Один диалог объединяет сделки между той же парой участников.
    private static IQueryable<PlacementDeal> Pair(AppDbContext db, string current, string partner) =>
        db.PlacementDeals.Where(deal =>
            (deal.Offer.AdvertiserId == current && deal.Offer.PublisherId == partner) ||
            (deal.Offer.AdvertiserId == partner && deal.Offer.PublisherId == current));

    private static Task<string?> Partner(AppDbContext db, Guid id, string current, CancellationToken ct) =>
        ForMember(db, id, current)
            .Select(deal => deal.Offer.AdvertiserId == current ? deal.Offer.PublisherId : deal.Offer.AdvertiserId)
            .SingleOrDefaultAsync(ct);

    internal static void AddSystemMessage(AppDbContext db, Guid dealId, string sender, string text, DateTime time) =>
        db.DealMessages.Add(new DealMessage
        {
            DealId = dealId, SenderId = sender, ClientId = Guid.NewGuid(), Text = text, SentAtUtc = time, IsSystem = true
        });

    private static async Task<IResult> ChatWork(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        var partner = await Partner(db, id, current, ct);
        if (partner is null) return Missing();
        var pair = Pair(db, current, partner).AsNoTracking();
        var deals = await pair.OrderByDescending(item => item.AcceptedAtUtc).ThenBy(item => item.Id)
            .Select(item => new
            {
                item.Id, item.PlacementTitle, item.StartDate, item.EndDate,
                Incoming = item.Offer.PublisherId == current,
                Completed = item.CompletedAtUtc != null, Cancelled = item.CancelledAtUtc != null
            }).ToListAsync(ct);
        var submissions = (await db.DealSubmissions.AsNoTracking().Where(item => pair.Any(deal => deal.Id == item.DealId))
            .Include(item => item.ExtraPhotos).OrderBy(item => item.SubmittedAtUtc).ThenBy(item => item.Id).ToListAsync(ct))
            .ToLookup(item => item.DealId);
        return Results.Ok(deals.Select(deal => new
        {
            deal.Id, deal.PlacementTitle, deal.StartDate, deal.EndDate, deal.Incoming, deal.Completed, deal.Cancelled,
            canSubmit = deal.Incoming && !deal.Completed && !deal.Cancelled && !submissions[deal.Id].Any(item => item.Decision == null),
            canDecide = !deal.Incoming && !deal.Completed && !deal.Cancelled,
            submissions = submissions[deal.Id].Select(SubmissionView)
        }));
    }

    private static string? SystemCode(string text) => text switch
    {
        "Новая сделка согласована" => "deal_agreed",
        "Исполнитель отправил результат на проверку." => "result_submitted",
        "Рекламодатель вернул работу на доработку." => "revision_requested",
        "Сделка успешно завершена." => "deal_completed",
        _ when text.StartsWith("Сделка отменена. Причина: ", StringComparison.Ordinal) => "deal_cancelled",
        _ => null
    };

    private static string? SystemReason(string text) =>
        SystemCode(text) == "deal_cancelled" ? text["Сделка отменена. Причина: ".Length..] : null;

    private static async Task<IResult> ListChats(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        var deals = await db.PlacementDeals.AsNoTracking().Where(item =>
            item.Offer.AdvertiserId == current || item.Offer.PublisherId == current)
            .Select(item => new
            {
                item.Id, item.PlacementTitle, item.AcceptedAtUtc,
                PartnerId = item.Offer.PublisherId == current ? item.Offer.AdvertiserId : item.Offer.PublisherId,
                Unread = db.DealMessages.Count(message => message.DealId == item.Id && message.SenderId != current
                    && message.Id > (item.Offer.PublisherId == current ? item.PublisherReadThrough : item.AdvertiserReadThrough))
            }).ToListAsync(ct);
        var ids = deals.Select(item => item.Id).ToArray();
        var partners = deals.Select(item => item.PartnerId).Distinct().ToArray();
        var people = await db.Users.Where(item => partners.Contains(item.Id))
            .Select(item => new { item.Id, item.Name, item.AvatarId }).ToDictionaryAsync(item => item.Id, ct);
        var last = await db.DealMessages.Where(item => ids.Contains(item.DealId) &&
            item.Id == db.DealMessages.Where(message => message.DealId == item.DealId).Max(message => message.Id))
            .Select(item => new { item.Id, item.DealId, item.Text, item.IsSystem, item.SentAtUtc })
            .ToDictionaryAsync(item => item.DealId, ct);
        return Results.Ok(deals.GroupBy(item => item.PartnerId).Select(pair =>
        {
            // The earliest deal is a stable URL. All other deal IDs serve as aliases.
            var canonical = pair.OrderBy(item => item.AcceptedAtUtc).ThenBy(item => item.Id).First();
            var recent = pair.OrderByDescending(item => last.GetValueOrDefault(item.Id)?.SentAtUtc ?? item.AcceptedAtUtc)
                .ThenByDescending(item => last.GetValueOrDefault(item.Id)?.Id).ThenBy(item => item.Id).First();
            var message = last.GetValueOrDefault(recent.Id);
            return new
            {
                canonical.Id, recent.PlacementTitle, RecentDealId = recent.Id,
                DealIds = pair.Select(item => item.Id).ToArray(),
                Unread = pair.Sum(item => item.Unread), Partner = people.GetValueOrDefault(pair.Key),
                LastText = message == null ? null : message.Text.Length == 0 ? "Вложение" : message.Text,
                LastSystemCode = message == null ? null : message.IsSystem ? SystemCode(message.Text) : message.Text.Length == 0 ? "attachment" : null,
                LastSystemReason = message?.IsSystem == true ? SystemReason(message.Text) : null,
                UpdatedAt = Utc(message?.SentAtUtc ?? recent.AcceptedAtUtc)
            };
        }).OrderByDescending(item => item.UpdatedAt).ThenBy(item => item.Id));
    }

    // История выдаётся порциями только после проверки участия в сделке.
    private static async Task<IResult> ListMessages(Guid id, long? before, long? after, AppDbContext db,
        ClaimsPrincipal user, CancellationToken ct)
    {
        const int pageSize = 50;
        var current = UserId(user);
        var partner = await Partner(db, id, current, ct);
        if (partner is null) return Missing();
        var deals = Pair(db, current, partner);
        var query = db.DealMessages.AsNoTracking().Where(item => deals.Any(deal => deal.Id == item.DealId));
        if (before is { } upper) query = query.Where(item => item.Id < upper);
        if (after is { } lower) query = query.Where(item => item.Id > lower);
        var page = await (after.HasValue ? query.OrderBy(item => item.Id) : query.OrderByDescending(item => item.Id))
            .Take(pageSize + 1).Select(item => new
            {
                item.Id, item.DealId, item.IsSystem, item.Text, item.SentAtUtc, Name = item.Sender.Name, Mine = item.SenderId == current,
                DealTitle = item.IsSystem ? deals.Where(deal => deal.Id == item.DealId).Select(deal => deal.PlacementTitle).FirstOrDefault() : null,
                Attachments = item.Attachments.OrderBy(file => file.Position)
                    .Select(file => new { file.Id, file.Name, file.ContentType }).ToList()
            }).ToListAsync(ct);
        return Results.Ok(new
        {
            hasMore = page.Count > pageSize,
            items = page.Take(pageSize).OrderBy(item => item.Id)
                .Select(item => new { item.Id, item.DealId, item.DealTitle, item.IsSystem, item.Text, item.Name, item.Mine, item.Attachments,
                    SystemCode = item.IsSystem ? SystemCode(item.Text) : null, SystemReason = item.IsSystem ? SystemReason(item.Text) : null, sentAt = Utc(item.SentAtUtc) })
        });
    }

    // Проверяем участника, ограничения взаимодействия и уникальный ID повторного запроса.
    private static async Task<IResult> SendMessage(Guid id, HttpRequest request, AppDbContext db,
        ClaimsPrincipal user, PhotoStorage storage, CancellationToken ct)
    {
        var current = UserId(user);
        if (!await ForMember(db, id, current).AnyAsync(ct)) return Missing();
        MessageInput? input;
        IFormFile[] files = [];
        if (request.HasFormContentType)
        {
            var form = await SharedPhotoEndpoints.ReadForm(request, ct);
            if (form is null || !Guid.TryParse(form["clientId"], out var key)) return Bad("Не удалось прочитать сообщение.");
            input = new MessageInput(key, form["text"].ToString());
            files = form.Files.GetFiles("file").ToArray();
            if (files.Length != form.Files.Count || files.Length > ChatFiles.CountLimit)
                return Bad("Прикрепите не более трёх файлов.");
        }
        else
        {
            try { input = await request.ReadFromJsonAsync<MessageInput>(ct); }
            catch (Exception error) when (error is System.Text.Json.JsonException or InvalidOperationException)
            { return Bad("Не удалось прочитать сообщение."); }
        }

        var text = input?.Text?.Trim() ?? "";
        if (input is null || input.ClientId == Guid.Empty || text.Length > 2000 || (text.Length == 0 && files.Length == 0))
            return Bad("Добавьте текст до 2000 символов или вложение.");
        var types = files.Select(ChatFiles.DetectType).ToArray();
        if (types.Any(type => type is null)) return Bad("Допустимы читаемые JPG, PNG, WebP и PDF до 5 МБ на файл.");

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var partner = await Partner(db, id, current, ct);
        if (partner is null) return Missing();
        var pair = Pair(db, current, partner);
        var existing = await db.DealMessages.AsNoTracking().Where(item =>
            pair.Any(deal => deal.Id == item.DealId) && !item.IsSystem &&
            item.SenderId == current && item.ClientId == input.ClientId).OrderBy(item => item.Id).FirstOrDefaultAsync(ct);
        if (existing is not null)
            return existing.Text == text ? Results.Ok(new { existing.Id }) : Conflict("Такое сообщение уже отправлено.");

        if (await ModerationAccess.Blocked(db, current, partner, ct))
            return ModerationAccess.InteractionDenied();

        var message = new DealMessage { DealId = id, SenderId = current, ClientId = input.ClientId, Text = text, SentAtUtc = DateTime.UtcNow };
        var written = new List<Guid>();
        var committing = false;
        try
        {
            for (var position = 0; position < files.Length; position++)
            {
                var file = files[position];
                var stored = await storage.WriteAsync(file, ct);
                written.Add(stored);
                message.Attachments.Add(new ChatAttachment
                {
                    Id = stored, Name = ChatFiles.SafeName(file.FileName), ContentType = types[position]!, Position = position
                });
            }
            db.DealMessages.Add(message);
            SocialEndpoints.Notify(db, partner, "message", id, "chat:" + id + ":" + current + ":" + input.ClientId);
            await db.SaveChangesAsync(ct);
            committing = true;
            await transaction.CommitAsync(ct);
            return Results.Ok(new { message.Id });
        }
        catch
        {
            if (!committing) storage.Remove(written);
            throw;
        }
    }

    private static async Task<IResult> MarkRead(Guid id, ReadInput input, AppDbContext db,
        ClaimsPrincipal user, CancellationToken ct)
    {
        var current = UserId(user);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var partner = await Partner(db, id, current, ct);
        if (partner is null) return Missing();
        var member = Pair(db, current, partner);
        if (!await db.DealMessages.AnyAsync(item => item.Id == input.Through && member.Any(deal => deal.Id == item.DealId), ct))
            return Bad("Сообщение для отметки о прочтении недоступно.");
        await member.Where(item => item.Offer.AdvertiserId == current && item.AdvertiserReadThrough < input.Through)
            .ExecuteUpdateAsync(set => set.SetProperty(item => item.AdvertiserReadThrough, input.Through), ct);
        await member.Where(item => item.Offer.PublisherId == current && item.PublisherReadThrough < input.Through)
            .ExecuteUpdateAsync(set => set.SetProperty(item => item.PublisherReadThrough, input.Through), ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private sealed record MessageInput(Guid ClientId, string? Text);
    private sealed record ReadInput(long Through);
}
