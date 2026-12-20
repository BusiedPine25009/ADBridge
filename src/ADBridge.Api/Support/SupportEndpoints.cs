// API создания обращений, гостевого доступа, переписки, вложений, очереди и управления статусами.
using System.Net.Mail;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using ADBridge.Api.Data;
using ADBridge.Api.Workspace;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Support;

internal static class SupportEndpoints
{
    private static readonly RequestSizeLimitAttribute UploadLimit = new(26 * 1024 * 1024);

    public static void MapUserSupportReads(this RouteGroupBuilder group)
    {
        group.MapGet("/support/tickets", UserList);
        group.MapGet("/support/tickets/{id:guid}", (Guid id, AppDbContext db, ClaimsPrincipal user, HttpContext context, CancellationToken ct) =>
            Detail(Owned(db, user).Where(ticket => ticket.Id == id), context, false, ct));
        group.MapGet("/support/tickets/{id:guid}/attachments/{photoId:guid}", (Guid id, Guid photoId, AppDbContext db, ClaimsPrincipal user, PhotoStorage storage, HttpContext context, CancellationToken ct) =>
            Download(Owned(db, user).Where(ticket => ticket.Id == id), photoId, db, storage, context, ct));
    }
    public static void MapUserSupportWrites(this RouteGroupBuilder group)
    {
        group.MapPost("/support/tickets", CreateUser).WithMetadata(UploadLimit).RequireRateLimiting("support-create");
        group.MapPost("/support/tickets/{id:guid}/messages", (Guid id, HttpRequest request, AppDbContext db, ClaimsPrincipal user, PhotoStorage storage, CancellationToken ct) =>
            Reply(Owned(db, user).Where(ticket => ticket.Id == id), request, db, storage, Owner(user), false, ct)).WithMetadata(UploadLimit);
    }
    public static void MapGuestSupportReads(this RouteGroupBuilder group)
    {
        group.MapGet("/tickets/{number:long}", async (long number, AppDbContext db, HttpContext context, CancellationToken ct) =>
        {
            var id = await GuestId(number, db, context, ct);
            return id is { } allowed ? await Detail(db.SupportTickets.Where(ticket => ticket.Id == allowed), context, false, ct) : Missing();
        });
        group.MapGet("/tickets/{number:long}/attachments/{photoId:guid}", async (long number, Guid photoId, AppDbContext db, PhotoStorage storage, HttpContext context, CancellationToken ct) =>
        {
            var id = await GuestId(number, db, context, ct);
            return id is { } allowed ? await Download(db.SupportTickets.Where(ticket => ticket.Id == allowed), photoId, db, storage, context, ct) : Missing();
        });
    }
    public static void MapGuestSupportWrites(this RouteGroupBuilder group)
    {
        group.MapPost("/tickets", CreateGuest).WithMetadata(UploadLimit).RequireRateLimiting("support-create");
        group.MapPost("/tickets/{number:long}/messages", async (long number, HttpRequest request, AppDbContext db, PhotoStorage storage, CancellationToken ct) =>
        {
            var id = await GuestId(number, db, request.HttpContext, ct);
            return id is { } allowed ? await Reply(db.SupportTickets.Where(ticket => ticket.Id == allowed && ticket.OwnerId == null), request, db, storage, null, false, ct) : Missing();
        }).WithMetadata(UploadLimit);
    }
    public static void MapAdminSupportReads(this RouteGroupBuilder group)
    {
        group.MapGet("/support", AdminList);
        group.MapGet("/support/{id:guid}", (Guid id, AppDbContext db, HttpContext context, CancellationToken ct) =>
            Detail(db.SupportTickets.Where(ticket => ticket.Id == id), context, true, ct));
        group.MapGet("/support/{id:guid}/attachments/{photoId:guid}", (Guid id, Guid photoId, AppDbContext db, PhotoStorage storage, HttpContext context, CancellationToken ct) =>
            Download(db.SupportTickets.Where(ticket => ticket.Id == id), photoId, db, storage, context, ct));
    }
    public static void MapAdminSupportWrites(this RouteGroupBuilder group)
    {
        group.MapPost("/support/{id:guid}/messages", (Guid id, HttpRequest request, AppDbContext db, ClaimsPrincipal user, PhotoStorage storage, CancellationToken ct) =>
            Reply(db.SupportTickets.Where(ticket => ticket.Id == id), request, db, storage, Owner(user), true, ct)).WithMetadata(UploadLimit);
        group.MapPut("/support/{id:guid}/status", ChangeStatus);
        group.MapPut("/support/{id:guid}/priority", ChangePriority);
    }

    private static IQueryable<SupportTicket> Owned(AppDbContext db, ClaimsPrincipal user) => db.SupportTickets.Where(ticket => ticket.OwnerId == Owner(user));
    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);
    private static string Clean(string? value) => value?.Trim() ?? "";
    private static IResult Error(string code, string message, int status = 400) => Results.Json(new { code, message }, statusCode: status);
    private static IResult Missing() => Error("support_missing", "Обращение не найдено или код доступа неверен.", 404);
    private static IResult Closed() => Error("support_closed", "Обращение закрыто.", 409);

    // Гостевой доступ: номер плюс секретный код, в базе хранится хеш кода.
    private static async Task<Guid?> GuestId(long number, AppDbContext db, HttpContext context, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "private, no-store";
        var code = context.Request.Headers["X-Support-Code"].ToString();
        if (number <= 0 || code.Length != 43) return null;
        var ticket = await db.SupportTickets.AsNoTracking().Where(item => item.Number == number && item.OwnerId == null)
            .Select(item => new { item.Id, item.AccessCodeHash }).SingleOrDefaultAsync(ct);
        if (ticket?.AccessCodeHash is null) return null;
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(code));
        return CryptographicOperations.FixedTimeEquals(hash, Convert.FromHexString(ticket.AccessCodeHash)) ? ticket.Id : null;
    }

    private static object Summary(SupportTicket ticket, QueueItem? rank = null, bool admin = false) => new
    {
        ticket.Id, ticket.Number, ticket.Subject, ticket.Category, ticket.Status, ticket.PriorityOverride,
        recommendedPriority = rank?.RecommendedPriority, effectivePriority = rank?.EffectivePriority, overdue = rank?.Overdue ?? false,
        createdAt = Utc(ticket.CreatedAtUtc), updatedAt = Utc(ticket.UpdatedAtUtc),
        firstResponseAt = ticket.FirstResponseAtUtc is { } first ? Utc(first) : (DateTime?)null,
        resolvedAt = ticket.ResolvedAtUtc is { } resolved ? Utc(resolved) : (DateTime?)null,
        waitingSince = Utc(ticket.WaitingSinceUtc), guest = ticket.OwnerId is null,
        ownerId = admin ? ticket.OwnerId : null, ownerName = admin ? ticket.Owner?.Name : null,
        contactEmail = admin ? ticket.ContactEmail ?? ticket.Owner?.Email : null
    };

    private static async Task<IResult> UserList(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var tickets = await Owned(db, user).AsNoTracking().OrderByDescending(ticket => ticket.UpdatedAtUtc).ThenByDescending(ticket => ticket.Number).ToListAsync(ct);
        return Results.Ok(tickets.Select(ticket => Summary(ticket)));
    }
    // Читаем обращения, передаём в очередь только параметры алгоритма и применяем фильтры.
    private static async Task<IResult> AdminList(string? q, string? status, string? category, string? priority, int? page,
        AppDbContext db, SupportQueue queue, CancellationToken ct)
    {
        var tickets = await db.SupportTickets.AsNoTracking().Include(ticket => ticket.Owner).ToListAsync(ct);
        var (analysis, source) = await queue.AnalyzeAsync(new QueueInput(SupportRules.Seconds(DateTime.UtcNow), tickets.Select(SupportRules.Input).ToArray()), ct);
        var byId = tickets.ToDictionary(ticket => ticket.Id.ToString());
        var matches = analysis.Items.Where(item =>
        {
            var ticket = byId[item.Id];
            return (string.IsNullOrEmpty(status) || (status == "open" ? SupportRules.Open(ticket.Status) : ticket.Status == status)) &&
                (string.IsNullOrEmpty(category) || ticket.Category == category) &&
                (string.IsNullOrEmpty(priority) || item.EffectivePriority == priority) &&
                SearchText.Matches(q, ticket.Number.ToString(), ticket.Subject, ticket.ContactEmail, ticket.Owner?.Email, ticket.Owner?.Name);
        }).ToArray();
        const int size = 50;
        var number = Math.Clamp(page ?? 1, 1, Math.Max(1, (matches.Length + size - 1) / size));
        return Results.Ok(new { items = matches.Skip((number - 1) * size).Take(size).Select(item => Summary(byId[item.Id], item, true)),
            total = matches.Length, page = number, pageSize = size, stats = analysis.Stats, source });
    }

    private static async Task<IResult> Detail(IQueryable<SupportTicket> query, HttpContext context, bool admin, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "private, no-store";
        var ticket = await query.AsNoTracking().Include(item => item.Owner).Include(item => item.Messages).ThenInclude(message => message.Attachments)
            .Include(item => item.Events).AsSplitQuery().SingleOrDefaultAsync(ct);
        if (ticket is null) return Missing();
        var rank = SupportRules.Analyze(new QueueInput(SupportRules.Seconds(DateTime.UtcNow), [SupportRules.Input(ticket)])).Items.Single();
        return Results.Ok(new { ticket = Summary(ticket, rank, admin),
            messages = ticket.Messages.OrderBy(message => message.CreatedAtUtc).ThenBy(message => message.Id).Select(message => new
            {
                message.Id, message.SenderKind, message.Text, createdAt = Utc(message.CreatedAtUtc),
                photos = message.Attachments.OrderBy(photo => photo.Position).Select(photo => photo.PhotoId)
            }),
            events = ticket.Events.OrderBy(item => item.CreatedAtUtc).ThenBy(item => item.Id).Select(item => new { item.Id, item.Kind, item.Value, createdAt = Utc(item.CreatedAtUtc) }) });
    }

    // Выдача файла возможна только внутри обращения, разрешённого текущему посетителю.
    private static async Task<IResult> Download(IQueryable<SupportTicket> allowed, Guid photoId, AppDbContext db, PhotoStorage storage, HttpContext context, CancellationToken ct)
    {
        var photo = await db.Set<SupportAttachment>().AsNoTracking().Where(item => item.PhotoId == photoId && allowed.Any(ticket => ticket.Id == item.Message.TicketId))
            .Select(item => item.Photo).SingleOrDefaultAsync(ct);
        if (photo is null) return Missing();
        context.Response.Headers.CacheControl = "private, no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        try { return Results.File(storage.Open(photo.Id), photo.ContentType); }
        catch (IOException) { return Missing(); }
    }

    private static Task<IResult> CreateUser(HttpRequest request, AppDbContext db, ClaimsPrincipal user, PhotoStorage storage, CancellationToken ct) =>
        Create(request, db, storage, Owner(user), ct);
    private static Task<IResult> CreateGuest(HttpRequest request, AppDbContext db, PhotoStorage storage, CancellationToken ct) =>
        Create(request, db, storage, null, ct);
    // Создаём уникальный номер, первое сообщение и метаданные приложенных фотографий в транзакции.
    private static async Task<IResult> Create(HttpRequest request, AppDbContext db, PhotoStorage storage, string? ownerId, CancellationToken ct)
    {
        var form = await SharedPhotoEndpoints.ReadForm(request, ct);
        if (form is null) return Error("support_invalid", "Проверьте поля обращения.");
        var category = Clean(form["category"]);
        var subject = Clean(form["subject"]);
        var text = Clean(form["text"]);
        var email = Clean(form["email"]);
        if (!SupportRules.Categories.Contains(category) || subject.Length is < 3 or > 160 || text.Length is < 1 or > 5000)
            return Error("support_invalid", "Проверьте поля обращения.");
        if (ownerId is null && (email.Length > 254 || !MailAddress.TryCreate(email, out var parsed) || parsed.Address != email))
            return Error("support_email", "Укажите действительный email.");
        var files = ReadPhotos(form);
        if (files is null) return Error("support_photos", "Прикрепите до пяти фотографий JPG, PNG или WebP до 5 МБ.");
        var code = ownerId is null ? WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32)) : null;
        var now = DateTime.UtcNow;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var number = (await db.SupportTickets.MaxAsync(ticket => (long?)ticket.Number, ct) ?? 0) + 1;
        var ticket = new SupportTicket { Number = number, OwnerId = ownerId, ContactEmail = ownerId is null ? email : null,
            AccessCodeHash = code is null ? null : Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(code))),
            Category = category, Subject = subject, CreatedAtUtc = now, UpdatedAtUtc = now, WaitingSinceUtc = now };
        await SharedPhotoEndpoints.SaveManyAsync(db, storage, files, photos =>
        {
            ticket.Messages.Add(Message(Guid.NewGuid(), ownerId, "user", text, now, photos));
            ticket.Events.Add(new SupportEvent { Kind = "status", Value = "new", CreatedAtUtc = now });
            db.SupportTickets.Add(ticket);
        }, transaction, ct);
        request.HttpContext.Response.Headers.CacheControl = "private, no-store";
        return Results.Ok(new { ticket.Id, ticket.Number, accessCode = code });
    }

    private static List<(IFormFile File, string ContentType)>? ReadPhotos(IFormCollection form)
    {
        var files = form.Files.GetFiles("photo");
        if (files.Count != form.Files.Count || files.Count > PhotoStorage.MaxPhotos) return null;
        var result = new List<(IFormFile, string)>();
        foreach (var file in files)
        {
            var type = PhotoStorage.ReadContentType(file);
            if (type is null) return null;
            result.Add((file, type));
        }
        return result;
    }
    private static SupportMessage Message(Guid id, string? author, string kind, string text, DateTime now, IReadOnlyList<SharedPhoto> photos)
    {
        var message = new SupportMessage { Id = id, AuthorId = author, SenderKind = kind, Text = text, CreatedAtUtc = now };
        for (var i = 0; i < photos.Count; i++) message.Attachments.Add(new SupportAttachment { Photo = photos[i], Position = i });
        return message;
    }

    // Проверяем доступ, состояние и уникальность сообщения; ответ может изменить статус и создать уведомление.
    private static async Task<IResult> Reply(IQueryable<SupportTicket> allowed, HttpRequest request, AppDbContext db, PhotoStorage storage,
        string? actor, bool admin, CancellationToken ct)
    {
        if (!await allowed.AnyAsync(ct)) return Missing();
        var form = await SharedPhotoEndpoints.ReadForm(request, ct);
        if (form is null) return Error("support_invalid_message", "Введите сообщение или добавьте фотографию.");
        var text = Clean(form["text"]);
        var files = ReadPhotos(form);
        if (files is null) return Error("support_photos", "Прикрепите до пяти фотографий JPG, PNG или WebP до 5 МБ.");
        if (text.Length > 5000 || (text.Length == 0 && files.Count == 0) || !Guid.TryParse(form["clientId"], out var id) || id == Guid.Empty)
            return Error("support_invalid_message", "Введите сообщение или добавьте фотографию.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var ticket = await allowed.SingleOrDefaultAsync(ct);
        if (ticket is null) return Missing();
        var existing = await db.Set<SupportMessage>().AsNoTracking().SingleOrDefaultAsync(message => message.Id == id, ct);
        if (existing is not null) return existing.TicketId == ticket.Id && existing.AuthorId == actor && existing.SenderKind == (admin ? "support" : "user") && existing.Text == text
            ? Results.NoContent() : Error("support_duplicate", "Сообщение уже существует.", 409);
        if (ticket.Status == "closed") return Closed();
        var now = DateTime.UtcNow;
        await SharedPhotoEndpoints.SaveManyAsync(db, storage, files, photos =>
        {
            var message = Message(id, actor, admin ? "support" : "user", text, now, photos);
            message.TicketId = ticket.Id;
            db.Set<SupportMessage>().Add(message);
            ticket.UpdatedAtUtc = now;
            if (admin)
            {
                ticket.FirstResponseAtUtc ??= now;
                if (ticket.Status is "new" or "review") SetStatus(db, ticket, "waiting", now);
                Log(db, actor!, ticket, "support-reply", "reply");
                if (ticket.OwnerId is { } owner) SocialEndpoints.Notify(db, owner, "support-reply", ticket.Id, "support-reply:" + id);
            }
            else if (ticket.Status is "waiting" or "resolved") SetStatus(db, ticket, "review", now);
        }, transaction, ct);
        return Results.NoContent();
    }

    private static SupportEvent SetStatus(AppDbContext db, SupportTicket ticket, string status, DateTime now)
    {
        var wasWaiting = !SupportRules.NeedsSupport(ticket.Status);
        ticket.Status = status;
        if (wasWaiting && SupportRules.NeedsSupport(status)) ticket.WaitingSinceUtc = now;
        if (status == "resolved") ticket.ResolvedAtUtc = now;
        else if (status != "closed") ticket.ResolvedAtUtc = null;
        ticket.UpdatedAtUtc = now;
        var action = new SupportEvent { TicketId = ticket.Id, Kind = "status", Value = status, CreatedAtUtc = now };
        db.Set<SupportEvent>().Add(action);
        return action;
    }
    private static async Task<IResult> ChangeStatus(Guid id, StatusInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        if (!SupportRules.Statuses.Contains(input.Status)) return Error("support_status", "Выберите допустимый статус.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var ticket = await db.SupportTickets.FindAsync([id], ct);
        if (ticket is null) return Missing();
        if (ticket.Status == input.Status) return Results.NoContent();
        if (ticket.Status == "closed") return Closed();
        if (input.Status == "closed" && ticket.Status != "resolved") return Error("support_close_requires_resolved", "Сначала отметьте обращение как решённое.", 409);
        var action = SetStatus(db, ticket, input.Status!, DateTime.UtcNow);
        Log(db, Owner(user), ticket, "support-status", input.Status!);
        if (ticket.OwnerId is { } owner) SocialEndpoints.Notify(db, owner, "support-status", ticket.Id, "support-status:" + action.Id);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }
    // Ручной приоритет сохраняется отдельно от рекомендованного алгоритмом.
    private static async Task<IResult> ChangePriority(Guid id, PriorityInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        if (input.Priority is not null && !SupportRules.Priorities.Contains(input.Priority)) return Error("support_priority", "Выберите допустимый приоритет.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var ticket = await db.SupportTickets.FindAsync([id], ct);
        if (ticket is null) return Missing();
        if (ticket.Status == "closed") return Closed();
        if (ticket.PriorityOverride == input.Priority) return Results.NoContent();
        ticket.PriorityOverride = input.Priority;
        ticket.UpdatedAtUtc = DateTime.UtcNow;
        var value = input.Priority ?? "auto";
        db.Set<SupportEvent>().Add(new SupportEvent { TicketId = ticket.Id, Kind = "priority", Value = value, CreatedAtUtc = ticket.UpdatedAtUtc });
        Log(db, Owner(user), ticket, "support-priority", value);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }
    private static void Log(AppDbContext db, string moderator, SupportTicket ticket, string operation, string reason) =>
        db.ModerationActions.Add(new ModerationAction { ModeratorId = moderator, TargetKind = "support", TargetId = ticket.Id.ToString(), Operation = operation, Reason = reason });

    private sealed record StatusInput(string? Status);
    private sealed record PriorityInput(string? Priority);
}
