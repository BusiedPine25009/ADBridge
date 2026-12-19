using System.Security.Claims;
using ADBridge.Api.Data;
using ADBridge.Api.Matching;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

public static class WorkspaceEndpoints
{
    private static readonly Dictionary<string, string> Formats = new()
    {
        ["blogger"] = "Блогер",
        ["banner"] = "Рекламный баннер",
        ["bus"] = "Городской автобус",
        ["screen"] = "Цифровой экран",
        ["facade"] = "Фасад здания",
        ["stop"] = "Остановка",
        ["car"] = "Брендированный автомобиль"
    };

    public static void MapWorkspaceReads(this RouteGroupBuilder group)
    {
        group.MapTradingReads();
        group.MapOpenRequestReads();
        group.MapSocialReads();
        group.MapDealReads();
        group.MapProfileReads();
        group.MapGet("/trash", RecordRemoval.List);
        group.MapGet("/trash/impact/{kind}/{id:guid}", RecordRemoval.Impact);
        group.MapGet("/photos/{id:guid}", PhotoEndpoints.Get);
        group.MapGet("/placement-formats", () => Formats);
        group.MapGet("/request-geography", () => new { country = RequestGeography.Kazakhstan, cities = RequestGeography.Cities });
        group.MapGet("/placements", ListPlacements);
        group.MapGet("/placements/{id:guid}", GetPlacement);
        group.MapGet("/ad-requests", ListRequests);
        group.MapGet("/ad-requests/{id:guid}", GetRequest);
        group.MapGet("/ad-requests/{id:guid}/matches", MatchPlacements);
        group.MapGet("/subscriptions/placements/{id:guid}/recommendations", RecommendPlacements);
    }

    public static void MapWorkspaceWrites(this RouteGroupBuilder group)
    {
        group.MapTradingWrites();
        group.MapOpenRequestWrites();
        group.MapSocialWrites();
        group.MapDealWrites();
        group.MapProfileWrites();
        group.MapPut("/placements/{id:guid}/photos", PhotoEndpoints.SavePlacement).WithMetadata(PhotoEndpoints.RequestLimit);
        group.MapPut("/ad-requests/{id:guid}/photos", PhotoEndpoints.SaveRequest).WithMetadata(PhotoEndpoints.RequestLimit);
        group.MapDelete("/trash/{kind}/{id:guid}", RecordRemoval.PurgeOne);
        group.MapPost("/trash/empty", RecordRemoval.Empty);
        group.MapDelete("/placements/{id:guid}", RecordRemoval.DeletePlacement);
        group.MapDelete("/ad-requests/{id:guid}", RecordRemoval.DeleteRequest);
        group.MapPost("/trash/placement/{id:guid}/restore", RecordRemoval.RestorePlacement);
        group.MapPost("/trash/request/{id:guid}/restore", RecordRemoval.RestoreRequest);
        group.MapPost("/placements", CreatePlacement);
        group.MapPut("/placements/{id:guid}", UpdatePlacement);
        group.MapPut("/placements/{id:guid}/publication", SetPublication);
        group.MapPost("/ad-requests", CreateRequest);
        group.MapPut("/ad-requests/{id:guid}", UpdateRequest);
        group.MapPost("/ad-requests/{id:guid}/cancel", CancelRequest);
    }

    private static async Task<IResult> ListPlacements(
        AppDbContext db, ClaimsPrincipal user, CancellationToken ct,
        string? q = null, string? city = null, string? format = null, bool mine = false, bool drafts = false, bool? published = null)
    {
        if (q?.Length > 120 || city?.Length > 80 || (format is not null && !Formats.ContainsKey(format)))
        {
            return Results.BadRequest(new { message = "Проверьте параметры поиска и фильтры." });
        }

        var owner = Owner(user);
        var visible = db.Placements.AsNoTracking()
            .Where(item => item.DeletedAtUtc == null && !item.IsArchived && (mine ? item.OwnerId == owner : item.IsPublished));
        if (mine && drafts) visible = visible.Where(item => !item.IsPublished && !item.WasPublished);
        if (mine && published.HasValue) visible = visible.Where(item => item.IsPublished == published.Value);
        var cities = (await visible.Where(item => item.City != null).Select(item => item.City!).Distinct().ToListAsync(ct))
            .DistinctBy(cityName => cityName.ToUpperInvariant())
            .OrderBy(cityName => cityName, StringComparer.Create(System.Globalization.CultureInfo.GetCultureInfo("ru"), true));

        var titleSearch = SearchText.Normalize(q);
        foreach (var word in titleSearch.ToUpperInvariant().Split(' ', StringSplitOptions.RemoveEmptyEntries))
            visible = visible.Where(item => item.TitleKey.Contains(word));
        if (!string.IsNullOrWhiteSpace(city))
        {
            var cityKey = city.Trim().ToUpperInvariant();
            visible = visible.Where(item => item.CityKey == cityKey);
        }
        if (format is not null)
        {
            visible = visible.Where(item => item.Format == format);
        }

        var items = await visible.OrderBy(item => item.TitleKey).ThenBy(item => item.Id)
            .Select(item => new PlacementResponse(
                item.Id, item.Title, item.Description, item.City, item.Format, item.PriceKzt,
                item.IsPublished, item.WasPublished, item.OwnerId == owner, item.IsArchived, item.Country, item.Address, item.OwnerId, item.ModerationReason,
                item.Photos.OrderBy(photo => photo.Position).ThenBy(photo => photo.Id).Select(photo => photo.Id).Take(1).ToArray()))
            .ToListAsync(ct);
        return Results.Ok(new { items = items.Where(item => SearchText.Matches(titleSearch, item.Title)), cities });
    }

    private static async Task<IResult> GetPlacement(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var item = await db.Placements.AsNoTracking().Include(item => item.Photos)
            .SingleOrDefaultAsync(item => item.Id == id && item.DeletedAtUtc == null && (item.OwnerId == owner || (item.IsPublished && !item.IsArchived)), ct);
        return item is null ? Missing() : Results.Ok(PlacementView(item, owner));
    }

    private static async Task<IResult> CreatePlacement(
        PlacementInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var fields = ReadPlacement(input);
        if (input.Publish) RequirePublication(fields.City, fields.Format, fields.Errors);
        if (fields.Errors.Count > 0) return Results.ValidationProblem(fields.Errors);

        var item = new Placement
        {
            OwnerId = Owner(user), Title = fields.Title, TitleKey = fields.Title.ToUpperInvariant(),
            IsPublished = input.Publish, WasPublished = input.Publish
        };
        ApplyPlacement(item, fields, input.PriceKzt);
        db.Placements.Add(item);
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/placements/{item.Id}", PlacementView(item, item.OwnerId));
    }

    private static async Task<IResult> UpdatePlacement(
        Guid id, PlacementInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var item = await db.Placements.SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner && item.DeletedAtUtc == null && !item.IsArchived, ct);
        if (item is null) return await PlacementWriteDenied(id, db, ct);

        var fields = ReadPlacement(input);
        if (input.Publish && item.ModerationReason is not null) return ModerationAccess.PublicationDenied();
        if (item.IsPublished || input.Publish) RequirePublication(fields.City, fields.Format, fields.Errors);
        if (fields.Errors.Count > 0) return Results.ValidationProblem(fields.Errors);
        ApplyPlacement(item, fields, input.PriceKzt);
        item.IsPublished |= input.Publish;
        item.WasPublished |= item.IsPublished;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> SetPublication(
        Guid id, PublicationInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        if (input.IsPublished is not bool published)
            return Results.BadRequest(new { message = "Укажите состояние публикации." });

        var owner = Owner(user);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var item = await db.Placements.SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner && item.DeletedAtUtc == null && !item.IsArchived, ct);
        if (item is null) return await PlacementWriteDenied(id, db, ct);

        if (published)
        {
            if (item.ModerationReason is not null) return ModerationAccess.PublicationDenied();
            var errors = new Dictionary<string, string[]>();
            RequirePublication(item.City, item.Format, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
        }

        item.WasPublished |= item.IsPublished || published;
        item.IsPublished = published;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static void ApplyPlacement(Placement item, PlacementValues fields, long? amount)
    {
        item.Title = fields.Title;
        item.TitleKey = fields.Title.ToUpperInvariant();
        item.Description = fields.Description;
        item.City = fields.City;
        item.CityKey = fields.City?.ToUpperInvariant();
        item.Country = fields.Country;
        item.Address = fields.Address;
        item.Format = fields.Format;
        item.PriceKzt = amount;
    }

    private static async Task<IResult> ListRequests(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var items = await db.AdRequests.AsNoTracking().Where(item => item.OwnerId == owner && item.DeletedAtUtc == null && !item.IsArchived)
            .OrderByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.StartDate).ThenBy(item => item.Id)
            .ToListAsync(ct);
        return Results.Ok(items.Select(RequestView));
    }

    private static async Task<IResult> GetRequest(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var item = await db.AdRequests.AsNoTracking().Include(item => item.Photos).SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner && item.DeletedAtUtc == null, ct);
        return item is null ? Missing() : Results.Ok(RequestView(item));
    }

    private static Task<IResult> MatchPlacements(Guid id, AppDbContext db, ClaimsPrincipal user,
        PlacementMatcher matcher, CancellationToken ct) => Match(id, db, user, matcher, false, ct);

    private static Task<IResult> RecommendPlacements(Guid id, AppDbContext db, ClaimsPrincipal user,
        PlacementMatcher matcher, CancellationToken ct) => Match(id, db, user, matcher, true, ct);

    private static async Task<IResult> Match(Guid id, AppDbContext db, ClaimsPrincipal user,
        PlacementMatcher matcher, bool subscriptionsOnly, CancellationToken ct)
    {
        var owner = Owner(user);
        var request = await db.AdRequests.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner && item.DeletedAtUtc == null && !item.IsArchived, ct);
        if (request is null || (subscriptionsOnly && request.IsCancelled)) return Missing();
        if (request.ModerationReason is not null) return ModerationAccess.PublicationDenied();

        const int limit = 30;
        var published = db.Placements.AsNoTracking().Where(item => item.IsPublished && !item.IsArchived && item.DeletedAtUtc == null);
        if (subscriptionsOnly)
        {
            var announcements = SocialEndpoints.FollowedAnnouncements(db, owner);
            published = published.Where(site => announcements.Any(item => item.PlacementId == site.Id));
        }
        var candidates = await published.ToListAsync(ct);
        var byId = candidates.ToDictionary(item => item.Id);
        var cityKey = RequestGeography.CityName(request.City)?.ToUpperInvariant();
        var countryKey = RequestGeography.CountryName(request.Country)?.ToUpperInvariant();
        // Use day numbers starting at 1 in the matcher protocol.
        int? startDay = request.StartDate?.DayNumber + 1;
        int? endDay = request.EndDate?.DayNumber + 1;
        int? days = endDay - startDay + 1;
        var bookings = days is null ? null : await ReadBookings(db, byId.Keys.ToArray(), ct);
        var input = new MatcherInput(
            new MatcherRequest(cityKey, countryKey, request.Format, request.BudgetKzt, days, startDay, endDay),
            candidates.Select(item => new MatcherPlacement(item.Id, PlacementCityKey(item), item.Format!,
                item.PriceKzt, "estimate", RequestGeography.CountryName(item.Country)?.ToUpperInvariant(), null,
                bookings?.GetValueOrDefault(item.Id, []))).ToArray(), limit);

        try
        {
            var matches = await matcher.RunAsync(input, ct);
            var seen = new HashSet<Guid>();
            var items = new List<PlacementMatch>();
            if (matches.Length > limit) throw InvalidMatch();
            foreach (var match in matches)
            {
                if (match is null || !seen.Add(match.Id) || !byId.TryGetValue(match.Id, out var item)
                    || (cityKey is not null && PlacementCityKey(item) != cityKey)
                    || (request.Format is not null && item.Format != request.Format))
                    throw InvalidMatch();

                var reasons = new List<string>();
                var messages = new List<string>();
                var intervals = bookings?.GetValueOrDefault(item.Id, []);
                var availability = match.Availability ?? throw InvalidMatch();
                var validAvailability = availability switch
                {
                    "unknown" => intervals is null,
                    "no_overlap" => intervals is not null,
                    "busy" => intervals is { Length: > 0 },
                    _ => false
                };
                if (!validAvailability) throw InvalidMatch();

                var clarify = new List<string>();
                if (availability == "unknown") clarify.Add("availability");
                if (cityKey is not null)
                {
                    reasons.Add("same_city");
                    messages.Add("Совпадает город.");
                }
                if (request.Format is not null)
                {
                    reasons.Add("same_format");
                    messages.Add("Совпадает формат.");
                }
                if (countryKey is not null)
                {
                    var blogger = item.Format == "blogger";
                    var known = !blogger && RequestGeography.CountryName(item.Country) is not null;
                    if (known && RequestGeography.CountryName(item.Country)?.ToUpperInvariant() != countryKey) throw InvalidMatch();
                    reasons.Add(blogger ? "audience_country_unknown" : known ? "country_match" : "country_unknown");
                    if (known) messages.Add("Совпадает страна.");
                    else clarify.Add(blogger ? "audienceCountry" : "country");
                }
                reasons.Add(item.PriceKzt is null ? "price_unknown" : "price_estimate");
                clarify.Add("price");
                if (match.Reasons is null || !match.Reasons.SequenceEqual(reasons)
                    || match.Clarify is null || !match.Clarify.SequenceEqual(clarify)) throw InvalidMatch();

                items.Add(new PlacementMatch(item.Id, item.Title, item.City,
                    Formats.GetValueOrDefault(item.Format!, item.Format!), item.PriceKzt,
                    item.PriceKzt is null ? "Цена" : "Ориентировочная цена", string.Join(' ', messages), reasons, clarify,
                    availability, item.OwnerId != owner && !request.IsCancelled));
            }

            return Results.Ok(new
            {
                requestTitle = request.Title,
                startDate = request.StartDate,
                endDate = request.EndDate,
                noFilters = cityKey is null && countryKey is null && request.Format is null && request.BudgetKzt is null,
                limit,
                items
            });
        }
        catch (MatcherException error)
        {
            return Results.Json(new { message = error.Message }, statusCode: error.TimedOut ? 504 : 502);
        }
    }

    private static async Task<Dictionary<Guid, MatcherInterval[]>?> ReadBookings(
        AppDbContext db, Guid[] placementIds, CancellationToken ct)
    {
        if (placementIds.Length == 0) return [];

        try
        {
            var booked = await db.PlacementDeals.AsNoTracking()
                .Where(deal => deal.CancelledAtUtc == null && deal.CompletedAtUtc == null &&
                    placementIds.Contains(deal.Offer.PlacementId))
                .Select(deal => new { deal.Offer.PlacementId, deal.StartDate, deal.EndDate })
                .ToListAsync(ct);
            return booked.GroupBy(deal => deal.PlacementId).ToDictionary(group => group.Key,
                group => group.Select(deal => new MatcherInterval(deal.StartDate.DayNumber + 1, deal.EndDate.DayNumber + 1)).ToArray());
        }
        catch (SqliteException)
        {
            // The database provider logs the failed query. Matching can still use the catalogue.
            return null;
        }
    }

    private static string? PlacementCityKey(Placement item) =>
        RequestGeography.CityName(item.City)?.ToUpperInvariant() ?? item.CityKey;

    private static MatcherException InvalidMatch() => new("Модуль вернул недопустимый результат подбора.");

    private static async Task<IResult> CreateRequest(
        RequestInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var fields = RequestFields(input);
        if (fields.Errors.Count > 0) return Results.ValidationProblem(fields.Errors);

        var item = new AdRequest
        {
            OwnerId = Owner(user),
            Title = fields.Title,
            Description = fields.Description,
            City = fields.City,
            Country = fields.Country,
            Format = fields.Format,
            BudgetKzt = input.BudgetKzt,
            StartDate = input.StartDate,
            EndDate = input.EndDate,
            CreatedAtUtc = DateTime.UtcNow
        };
        db.AdRequests.Add(item);
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/ad-requests/{item.Id}", RequestView(item));
    }

    private static async Task<IResult> UpdateRequest(
        Guid id, RequestInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var fields = RequestFields(input);
        if (fields.Errors.Count > 0) return Results.ValidationProblem(fields.Errors);

        var owner = Owner(user);
        var count = await db.AdRequests.Where(item => item.Id == id && item.OwnerId == owner && !item.IsCancelled && !item.IsArchived && item.DeletedAtUtc == null)
            .ExecuteUpdateAsync(update => update
                .SetProperty(item => item.Title, fields.Title)
                .SetProperty(item => item.Description, fields.Description)
                .SetProperty(item => item.City, fields.City)
                .SetProperty(item => item.Format, fields.Format)
                .SetProperty(item => item.Country, fields.Country)
                .SetProperty(item => item.BudgetKzt, input.BudgetKzt)
                .SetProperty(item => item.StartDate, input.StartDate)
                .SetProperty(item => item.EndDate, input.EndDate), ct);
        if (count > 0) return Results.NoContent();
        return await db.AdRequests.AnyAsync(item => item.Id == id && item.OwnerId == owner && item.DeletedAtUtc == null, ct)
            ? Results.Conflict(new { message = "Отменённую или архивную заявку нельзя редактировать." })
            : Missing();
    }

    private static async Task<IResult> CancelRequest(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var count = await db.AdRequests.Where(item => item.Id == id && item.OwnerId == owner && item.DeletedAtUtc == null && !item.IsArchived)
            .ExecuteUpdateAsync(update => update.SetProperty(item => item.IsCancelled, true)
                .SetProperty(item => item.Audience, (string?)null).SetProperty(item => item.PublishedAtUtc, (DateTime?)null), ct);
        return count == 0 ? Missing() : Results.NoContent();
    }

    private static async Task<IResult> PlacementWriteDenied(Guid id, AppDbContext db, CancellationToken ct)
    {
        return await db.Placements.AnyAsync(item => item.Id == id && item.IsPublished && item.DeletedAtUtc == null, ct)
            ? Results.Json(new { message = "Эту площадку может изменить только её владелец." }, statusCode: 403)
            : Missing();
    }

    private static RequestValues RequestFields(RequestInput input)
    {
        var fields = new RequestValues(input.Title?.Trim() ?? "", OptionalText(input.Description),
            RequestGeography.CityName(input.City), RequestGeography.CountryName(input.Country),
            OptionalText(input.Format), new());
        if (fields.Title.Length is < 1 or > 120) fields.Errors["title"] = ["Укажите название длиной до 120 символов."];
        if (fields.Description?.Length > 3000) fields.Errors["description"] = ["Укажите описание длиной до 3000 символов."];
        if (fields.City?.Length > 80) fields.Errors["city"] = ["Укажите город длиной до 80 символов."];
        if (fields.Country?.Length > 80) fields.Errors["country"] = ["Укажите страну длиной до 80 символов."];
        if (fields.Format is not null && !Formats.ContainsKey(fields.Format))
            fields.Errors["format"] = ["Выберите формат из списка."];
        if (input.BudgetKzt is < 1 or > 9_007_199_254_740_991)
            fields.Errors["budgetKzt"] = ["Укажите целую положительную сумму в тенге (до 9 007 199 254 740 991)."];
        if (input.EndDate < input.StartDate)
            fields.Errors["period"] = ["Дата окончания должна быть не раньше даты начала."];
        return fields;
    }

    private static string? OptionalText(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static PlacementValues ReadPlacement(PlacementInput input)
    {
        var fields = new PlacementValues(input.Title?.Trim() ?? "", OptionalText(input.Description),
            RequestGeography.CityName(input.City), RequestGeography.CountryName(input.Country),
            OptionalText(input.Address), OptionalText(input.Format), new());
        if (fields.Title.Length is < 1 or > 120) fields.Errors["title"] = ["Укажите название длиной до 120 символов."];
        if (fields.Description?.Length > 3000) fields.Errors["description"] = ["Укажите описание длиной до 3000 символов."];
        if (fields.City?.Length > 80) fields.Errors["city"] = ["Укажите город длиной до 80 символов."];
        if (fields.Country?.Length > 80) fields.Errors["country"] = ["Укажите страну длиной до 80 символов."];
        if (fields.Address?.Length > 300) fields.Errors["address"] = ["Укажите адрес длиной до 300 символов."];
        if (fields.Format is not null && !Formats.ContainsKey(fields.Format)) fields.Errors["format"] = ["Выберите формат из списка."];
        if (input.PriceKzt is < 1 or > 1_000_000_000) fields.Errors["priceKzt"] = ["Укажите целую сумму от 1 до 1 000 000 000 тенге."];
        return fields;
    }

    private static void RequirePublication(string? city, string? format, Dictionary<string, string[]> errors)
    {
        if (format is null) errors["format"] = ["Выберите формат для публикации."];
        else if (format != "blogger" && city is null) errors["city"] = ["Укажите город или населённый пункт для публикации."];
    }

    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Missing() => Results.NotFound(new { message = "Запись не найдена или недоступна." });

    private static PlacementResponse PlacementView(Placement item, string owner) =>
        new(item.Id, item.Title, item.Description, item.City, item.Format, item.PriceKzt, item.IsPublished, item.WasPublished, item.OwnerId == owner, item.IsArchived, item.Country, item.Address, item.OwnerId, item.ModerationReason, PhotoIds(item.Photos));

    private static RequestResponse RequestView(AdRequest item) =>
        new(item.Id, item.Title, item.Description, item.City, item.Country, item.Format, item.BudgetKzt, item.StartDate, item.EndDate, item.IsCancelled, item.IsArchived, item.Audience, item.ModerationReason, PhotoIds(item.Photos));

    private static Guid[] PhotoIds(IEnumerable<RecordPhoto> photos) =>
        photos.OrderBy(item => item.Position).ThenBy(item => item.Id).Select(item => item.Id).ToArray();

    private sealed record PlacementMatch(Guid Id, string Title, string? City, string Format, long? PriceKzt, string PriceLabel, string Explanation, IReadOnlyList<string> Reasons, IReadOnlyList<string> Clarify, string Availability, bool CanOffer);
    private sealed record PlacementValues(string Title, string? Description, string? City, string? Country, string? Address, string? Format, Dictionary<string, string[]> Errors);
    private sealed record PlacementInput(string? Title, string? Description, string? City, string? Format, long? PriceKzt, string? Country, string? Address, bool Publish = false);
    private sealed record PublicationInput(bool? IsPublished);
    private sealed record RequestValues(string Title, string? Description, string? City, string? Country, string? Format, Dictionary<string, string[]> Errors);
    private sealed record RequestInput(string? Title, string? Description, string? City, string? Country, string? Format, long? BudgetKzt, DateOnly? StartDate, DateOnly? EndDate);
    private sealed record PlacementResponse(Guid Id, string Title, string? Description, string? City, string? Format, long? PriceKzt, bool IsPublished, bool WasPublished, bool IsMine, bool IsArchived, string? Country, string? Address, string OwnerId, string? ModerationReason, Guid[] PhotoIds);
    private sealed record RequestResponse(Guid Id, string Title, string? Description, string? City, string? Country, string? Format, long? BudgetKzt, DateOnly? StartDate, DateOnly? EndDate, bool IsCancelled, bool IsArchived, string? Audience, string? ModerationReason, Guid[] PhotoIds);
}
