// Создание, чтение, изменение и отмена личных заявок; часть класса WorkspaceEndpoints.
using System.Security.Claims;
using ADBridge.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

public static partial class WorkspaceEndpoints
{
    // Возвращаются только собственные заявки текущего пользователя.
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

    // Проверяем поля, создаём объект EF Core и сохраняем его в SQLite.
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

    private static RequestResponse RequestView(AdRequest item) =>
        new(item.Id, item.Title, item.Description, item.City, item.Country, item.Format, item.BudgetKzt, item.StartDate, item.EndDate, item.IsCancelled, item.IsArchived, item.Audience, item.ModerationReason, PhotoIds(item.Photos));

    private sealed record RequestValues(string Title, string? Description, string? City, string? Country, string? Format, Dictionary<string, string[]> Errors);
    private sealed record RequestInput(string? Title, string? Description, string? City, string? Country, string? Format, long? BudgetKzt, DateOnly? StartDate, DateOnly? EndDate);
    private sealed record RequestResponse(Guid Id, string Title, string? Description, string? City, string? Country, string? Format, long? BudgetKzt, DateOnly? StartDate, DateOnly? EndDate, bool IsCancelled, bool IsArchived, string? Audience, string? ModerationReason, Guid[] PhotoIds);
}
