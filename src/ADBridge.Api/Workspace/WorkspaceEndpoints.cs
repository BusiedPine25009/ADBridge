using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

public static class WorkspaceEndpoints
{
    private static readonly Dictionary<string, string> Formats = new()
    {
        ["blogger"] = "Блогеры",
        ["banner"] = "Рекламный баннер",
        ["bus"] = "Городской автобус",
        ["screen"] = "Цифровой экран",
        ["facade"] = "Фасад здания",
        ["stop"] = "Остановка",
        ["car"] = "Брендированный автомобиль"
    };

    public static void MapWorkspaceReads(this RouteGroupBuilder group)
    {
        group.MapGet("/placement-formats", () => Formats);
        group.MapGet("/placements", ListPlacements);
        group.MapGet("/placements/{id:guid}", GetPlacement);
        group.MapGet("/ad-requests", ListRequests);
        group.MapGet("/ad-requests/{id:guid}", GetRequest);
    }

    public static void MapWorkspaceWrites(this RouteGroupBuilder group)
    {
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
            Format = fields.Format,
            BudgetKzt = input.BudgetKzt,
            StartDate = input.StartDate!.Value,
            EndDate = input.EndDate!.Value,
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
                .SetProperty(item => item.BudgetKzt, input.BudgetKzt)
                .SetProperty(item => item.StartDate, input.StartDate!.Value)
                .SetProperty(item => item.EndDate, input.EndDate!.Value), ct);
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

    private static Fields RequestFields(RequestInput input)
    {
        var fields = ReadFields(input.Title, input.Description, input.City, input.Format, input.BudgetKzt, "budgetKzt");
        if (input.StartDate is null || input.EndDate is null || input.EndDate < input.StartDate)
        {
            fields.Errors["period"] = ["Укажите обе даты. Дата окончания должна быть не раньше даты начала."];
        }
        return fields;
    }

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
        new(item.Id, item.Title, item.Description, item.City, item.Format, item.BudgetKzt, item.StartDate, item.EndDate, item.IsCancelled);

    private sealed record Fields(string Title, string Description, string City, string Format, Dictionary<string, string[]> Errors);
    private sealed record PlacementInput(string? Title, string? Description, string? City, string? Format, long PriceKzt);
    private sealed record PublicationInput(bool? IsPublished);
    private sealed record RequestInput(string? Title, string? Description, string? City, string? Format, long BudgetKzt, DateOnly? StartDate, DateOnly? EndDate);
    private sealed record PlacementResponse(Guid Id, string Title, string Description, string City, string Format, long PriceKzt, bool IsPublished, bool IsMine);
    private sealed record RequestResponse(Guid Id, string Title, string Description, string City, string Format, long BudgetKzt, DateOnly StartDate, DateOnly EndDate, bool IsCancelled);
}
