using System.Security.Claims;
using ADBridge.Api.Data;
using ADBridge.Api.Matching;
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
        group.MapGet("/placement-formats", () => Formats);
        group.MapGet("/request-geography", () => new { country = RequestGeography.Kazakhstan, cities = RequestGeography.Cities });
        group.MapGet("/placements", ListPlacements);
        group.MapGet("/placements/{id:guid}", GetPlacement);
        group.MapGet("/ad-requests", ListRequests);
        group.MapGet("/ad-requests/{id:guid}", GetRequest);
        group.MapGet("/ad-requests/{id:guid}/matches", MatchPlacements);
    }

    public static void MapWorkspaceWrites(this RouteGroupBuilder group)
    {
        group.MapTradingWrites();
        group.MapPost("/placements", CreatePlacement);
        group.MapPut("/placements/{id:guid}", UpdatePlacement);
        group.MapPut("/placements/{id:guid}/publication", SetPublication);
        group.MapPost("/ad-requests", CreateRequest);
        group.MapPut("/ad-requests/{id:guid}", UpdateRequest);
        group.MapPost("/ad-requests/{id:guid}/cancel", CancelRequest);
    }

    private static async Task<IResult> ListPlacements(
        AppDbContext db, ClaimsPrincipal user, CancellationToken ct,
        string? q = null, string? city = null, string? format = null, bool mine = false)
    {
        if (q?.Length > 120 || city?.Length > 80 || (format is not null && !Formats.ContainsKey(format)))
        {
            return Results.BadRequest(new { message = "Проверьте параметры поиска и фильтры." });
        }

        var owner = Owner(user);
        var visible = db.Placements.AsNoTracking()
            .Where(item => mine ? item.OwnerId == owner : item.IsPublished);
        var cities = (await visible.Select(item => item.City).Distinct().ToListAsync(ct))
            .DistinctBy(cityName => cityName.ToUpperInvariant())
            .OrderBy(cityName => cityName, StringComparer.Create(System.Globalization.CultureInfo.GetCultureInfo("ru"), true));

        if (!string.IsNullOrWhiteSpace(q))
        {
            var titleKey = q.Trim().ToUpperInvariant();
            visible = visible.Where(item => item.TitleKey.Contains(titleKey));
        }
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
                item.IsPublished, item.OwnerId == owner))
            .ToListAsync(ct);
        return Results.Ok(new { items, cities });
    }

    private static async Task<IResult> GetPlacement(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var item = await db.Placements.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id && (item.IsPublished || item.OwnerId == owner), ct);
        return item is null ? Missing() : Results.Ok(PlacementView(item, owner));
    }

    private static async Task<IResult> CreatePlacement(
        PlacementInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var fields = ReadFields(input.Title, input.Description, input.City, input.Format, input.PriceKzt, "priceKzt");
        if (fields.Errors.Count > 0) return Results.ValidationProblem(fields.Errors);

        var item = new Placement
        {
            OwnerId = Owner(user),
            Title = fields.Title,
            TitleKey = fields.Title.ToUpperInvariant(),
            Description = fields.Description,
            City = fields.City,
            CityKey = fields.City.ToUpperInvariant(),
            Format = fields.Format,
            PriceKzt = input.PriceKzt
        };
        db.Placements.Add(item);
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/placements/{item.Id}", PlacementView(item, item.OwnerId));
    }

    private static async Task<IResult> UpdatePlacement(
        Guid id, PlacementInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var fields = ReadFields(input.Title, input.Description, input.City, input.Format, input.PriceKzt, "priceKzt");
        if (fields.Errors.Count > 0) return Results.ValidationProblem(fields.Errors);

        var owner = Owner(user);
        var titleKey = fields.Title.ToUpperInvariant();
        var cityKey = fields.City.ToUpperInvariant();
        var count = await db.Placements.Where(item => item.Id == id && item.OwnerId == owner)
            .ExecuteUpdateAsync(update => update
                .SetProperty(item => item.Title, fields.Title)
                .SetProperty(item => item.TitleKey, titleKey)
                .SetProperty(item => item.Description, fields.Description)
                .SetProperty(item => item.City, fields.City)
                .SetProperty(item => item.CityKey, cityKey)
                .SetProperty(item => item.Format, fields.Format)
                .SetProperty(item => item.PriceKzt, input.PriceKzt), ct);
        return count == 0 ? await PlacementWriteDenied(id, db, ct) : Results.NoContent();
    }

    private static async Task<IResult> SetPublication(
        Guid id, PublicationInput input, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        if (input.IsPublished is not bool published)
        {
            return Results.BadRequest(new { message = "Укажите состояние публикации." });
        }

        var owner = Owner(user);
        var count = await db.Placements.Where(item => item.Id == id && item.OwnerId == owner)
            .ExecuteUpdateAsync(update => update.SetProperty(item => item.IsPublished, published), ct);
        return count == 0 ? await PlacementWriteDenied(id, db, ct) : Results.NoContent();
    }

    private static async Task<IResult> ListRequests(AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var items = await db.AdRequests.AsNoTracking().Where(item => item.OwnerId == owner)
            .OrderByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.StartDate).ThenBy(item => item.Id)
            .ToListAsync(ct);
        return Results.Ok(items.Select(RequestView));
    }

    private static async Task<IResult> GetRequest(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var item = await db.AdRequests.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner, ct);
        return item is null ? Missing() : Results.Ok(RequestView(item));
    }

    private static async Task<IResult> MatchPlacements(
        Guid id, AppDbContext db, ClaimsPrincipal user, PlacementMatcher matcher, CancellationToken ct)
    {
        var owner = Owner(user);
        var request = await db.AdRequests.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id && item.OwnerId == owner, ct);
        if (request is null) return Missing();

        const int limit = 30;
        var candidates = await db.Placements.AsNoTracking().Where(item => item.IsPublished).ToListAsync(ct);
        var byId = candidates.ToDictionary(item => item.Id);
        var cityKey = RequestGeography.CityName(request.City)?.ToUpperInvariant();
        var countryKey = RequestGeography.CountryName(request.Country)?.ToUpperInvariant();
        int? days = request.StartDate is { } start && request.EndDate is { } end
            ? end.DayNumber - start.DayNumber + 1 : null;
        var input = new MatcherInput(
            new MatcherRequest(cityKey, countryKey, request.Format, request.BudgetKzt, days),
            candidates.Select(item => new MatcherPlacement(item.Id, PlacementCityKey(item), item.Format,
                item.PriceKzt, "estimate", null, null)).ToArray(), limit);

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
                    reasons.Add(blogger ? "audience_country_unknown" : "country_unknown");
                    messages.Add(blogger ? "Страну аудитории нужно уточнить." : "Страну размещения нужно уточнить.");
                }
                reasons.Add("price_estimate");
                if (match.Reasons is null || !match.Reasons.SequenceEqual(reasons)) throw InvalidMatch();
                messages.Add(request.BudgetKzt is null
                    ? "Итоговую стоимость нужно уточнить." : "Цена ориентировочная. Соответствие бюджету нужно уточнить.");

                items.Add(new PlacementMatch(item.Id, item.Title, item.City,
                    Formats.GetValueOrDefault(item.Format, item.Format), item.PriceKzt,
                    "Ориентировочная цена", string.Join(' ', messages), item.OwnerId != owner && !request.IsCancelled));
            }

            return Results.Ok(new
            {
                requestTitle = request.Title,
                startDate = request.StartDate,
                endDate = request.EndDate,
                noFilters = cityKey is null && countryKey is null && request.Format is null && request.BudgetKzt is null,
                limit,
                availabilityNote = "Доступность и условия размещения нужно уточнить у владельца площадки.",
                items
            });
        }
        catch (MatcherException error)
        {
            return Results.Json(new { message = error.Message }, statusCode: error.TimedOut ? 504 : 502);
        }
    }

    private static string PlacementCityKey(Placement item) =>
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
        var count = await db.AdRequests.Where(item => item.Id == id && item.OwnerId == owner && !item.IsCancelled)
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
        return await db.AdRequests.AnyAsync(item => item.Id == id && item.OwnerId == owner, ct)
            ? Results.Conflict(new { message = "Отменённую заявку нельзя редактировать." })
            : Missing();
    }

    private static async Task<IResult> CancelRequest(Guid id, AppDbContext db, ClaimsPrincipal user, CancellationToken ct)
    {
        var owner = Owner(user);
        var count = await db.AdRequests.Where(item => item.Id == id && item.OwnerId == owner)
            .ExecuteUpdateAsync(update => update.SetProperty(item => item.IsCancelled, true), ct);
        return count == 0 ? Missing() : Results.NoContent();
    }

    private static async Task<IResult> PlacementWriteDenied(Guid id, AppDbContext db, CancellationToken ct)
    {
        return await db.Placements.AnyAsync(item => item.Id == id && item.IsPublished, ct)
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

    private static Fields ReadFields(
        string? title, string? description, string? city, string? format, long amount, string amountKey)
    {
        var fields = new Fields(title?.Trim() ?? "", description?.Trim() ?? "",
            city?.Trim() ?? "", format ?? "", new());
        if (fields.Title.Length is < 2 or > 120) fields.Errors["title"] = ["Название должно содержать от 2 до 120 символов."];
        if (fields.Description.Length is < 1 or > 3000) fields.Errors["description"] = ["Введите описание длиной до 3000 символов."];
        if (fields.City.Length is < 2 or > 80) fields.Errors["city"] = ["Название города должно содержать от 2 до 80 символов."];
        if (!Formats.ContainsKey(fields.Format)) fields.Errors["format"] = ["Выберите формат из списка."];
        if (amount is < 1 or > 1_000_000_000) fields.Errors[amountKey] = ["Укажите целую сумму от 1 до 1 000 000 000 тенге."];
        return fields;
    }

    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Missing() => Results.NotFound(new { message = "Запись не найдена или недоступна." });

    private static PlacementResponse PlacementView(Placement item, string owner) =>
        new(item.Id, item.Title, item.Description, item.City, item.Format, item.PriceKzt, item.IsPublished, item.OwnerId == owner);

    private static RequestResponse RequestView(AdRequest item) =>
        new(item.Id, item.Title, item.Description, item.City, item.Country, item.Format, item.BudgetKzt, item.StartDate, item.EndDate, item.IsCancelled);

    private sealed record PlacementMatch(Guid Id, string Title, string City, string Format, long PriceKzt, string PriceLabel, string Explanation, bool CanOffer);
    private sealed record Fields(string Title, string Description, string City, string Format, Dictionary<string, string[]> Errors);
    private sealed record PlacementInput(string? Title, string? Description, string? City, string? Format, long PriceKzt);
    private sealed record PublicationInput(bool? IsPublished);
    private sealed record RequestValues(string Title, string? Description, string? City, string? Country, string? Format, Dictionary<string, string[]> Errors);
    private sealed record RequestInput(string? Title, string? Description, string? City, string? Country, string? Format, long? BudgetKzt, DateOnly? StartDate, DateOnly? EndDate);
    private sealed record PlacementResponse(Guid Id, string Title, string Description, string City, string Format, long PriceKzt, bool IsPublished, bool IsMine);
    private sealed record RequestResponse(Guid Id, string Title, string? Description, string? City, string? Country, string? Format, long? BudgetKzt, DateOnly? StartDate, DateOnly? EndDate, bool IsCancelled);
}
