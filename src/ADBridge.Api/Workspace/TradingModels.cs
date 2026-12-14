namespace ADBridge.Api.Data;

public sealed class PlacementOffer
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RequestId { get; set; }
    public Guid PlacementId { get; set; }
    public required string AdvertiserId { get; set; }
    public required string PublisherId { get; set; }
    public required string PlacementTitle { get; set; }
    public long AmountKzt { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public string? Comment { get; set; }
    public string Status { get; set; } = "pending";
    public DateTime CreatedAtUtc { get; set; }
}

public sealed class PlacementDeal
{
    public Guid Id { get; set; }
    public required PlacementOffer Offer { get; set; }
    public required string PlacementTitle { get; set; }
    public long AmountKzt { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public string? Comment { get; set; }
    public DateTime AcceptedAtUtc { get; set; }
}
