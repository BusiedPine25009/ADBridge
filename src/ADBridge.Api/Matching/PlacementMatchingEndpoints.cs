// Чтение заявки, доступных площадок и бронирований из SQLite, вызов C++ и проверка результатов.
using System.Security.Claims;
using ADBridge.Api.Data;
using ADBridge.Api.Matching;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

public static partial class WorkspaceEndpoints
{
    private static Task<IResult> MatchPlacements(Guid id, AppDbContext db, ClaimsPrincipal user,
        PlacementMatcher matcher, CancellationToken ct) => Match(id, db, user, matcher, false, ct);

    private static Task<IResult> RecommendPlacements(Guid id, AppDbContext db, ClaimsPrincipal user,
        PlacementMatcher matcher, CancellationToken ct) => Match(id, db, user, matcher, true, ct);

    // C# проверяет владельца заявки, читает опубликованные площадки и передаёт упрощённые данные алгоритму.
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
        // JSON содержит критерии заявки, ID и свойства площадок, известные интервалы бронирования.
        var input = new MatcherInput(
            new MatcherRequest(cityKey, countryKey, request.Format, request.BudgetKzt, days, startDay, endDay),
            candidates.Select(item => new MatcherPlacement(item.Id, PlacementCityKey(item), item.Format!,
                item.PriceKzt, "estimate", RequestGeography.CountryName(item.Country)?.ToUpperInvariant(), null,
                bookings?.GetValueOrDefault(item.Id, []))).ToArray(), limit);

        try
        {
            // Запускаем C++ и дальше сверяем ID, причины, уточнения и допустимые коды занятости.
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

    // Читаем интервалы действующих сделок; завершённые и отменённые не занимают даты.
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

    private sealed record PlacementMatch(Guid Id, string Title, string? City, string Format, long? PriceKzt, string PriceLabel, string Explanation, IReadOnlyList<string> Reasons, IReadOnlyList<string> Clarify, string Availability, bool CanOffer);
}
