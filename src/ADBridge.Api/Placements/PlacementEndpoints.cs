// Каталог площадок, черновики, редактирование и публикация; часть класса WorkspaceEndpoints.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

public static partial class WorkspaceEndpoints
{
    // Каталог содержит опубликованные записи; собственный список дополнительно фильтрует черновики.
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

    // Изменять данные может владелец той же записи, который найден по ID из сессии.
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

    private static async Task<IResult> PlacementWriteDenied(Guid id, AppDbContext db, CancellationToken ct)
    {
        return await db.Placements.AnyAsync(item => item.Id == id && item.IsPublished && item.DeletedAtUtc == null, ct)
            ? Results.Json(new { message = "Эту площадку может изменить только её владелец." }, statusCode: 403)
            : Missing();
    }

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

    // При публикации сервер проверяет необходимые поля площадки.
    private static void RequirePublication(string? city, string? format, Dictionary<string, string[]> errors)
    {
        if (format is null) errors["format"] = ["Выберите формат для публикации."];
        else if (format != "blogger" && city is null) errors["city"] = ["Укажите город или населённый пункт для публикации."];
    }

    private static PlacementResponse PlacementView(Placement item, string owner) =>
        new(item.Id, item.Title, item.Description, item.City, item.Format, item.PriceKzt, item.IsPublished, item.WasPublished, item.OwnerId == owner, item.IsArchived, item.Country, item.Address, item.OwnerId, item.ModerationReason, PhotoIds(item.Photos));

    private sealed record PlacementValues(string Title, string? Description, string? City, string? Country, string? Address, string? Format, Dictionary<string, string[]> Errors);
    private sealed record PlacementInput(string? Title, string? Description, string? City, string? Format, long? PriceKzt, string? Country, string? Address, bool Publish = false);
    private sealed record PublicationInput(bool? IsPublished);
    private sealed record PlacementResponse(Guid Id, string Title, string? Description, string? City, string? Format, long? PriceKzt, bool IsPublished, bool WasPublished, bool IsMine, bool IsArchived, string? Country, string? Address, string OwnerId, string? ModerationReason, Guid[] PhotoIds);
}
