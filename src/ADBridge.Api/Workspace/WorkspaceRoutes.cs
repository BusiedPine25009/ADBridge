// Маршрутизация площадок, заявок и общих функций рабочего пространства.
using System.Security.Claims;
using ADBridge.Api.Data;

namespace ADBridge.Api.Workspace;

public static partial class WorkspaceEndpoints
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

    private static string? OptionalText(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Missing() => Results.NotFound(new { message = "Запись не найдена или недоступна." });

    private static Guid[] PhotoIds(IEnumerable<RecordPhoto> photos) =>
        photos.OrderBy(item => item.Position).ThenBy(item => item.Id).Select(item => item.Id).ToArray();
}
