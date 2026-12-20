// Модели предложений и согласованных сделок с условиями размещения и статусами.
namespace ADBridge.Api.Data;

public sealed class PlacementOffer
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RequestId { get; set; }
    public Guid PlacementId { get; set; }
    public required string AdvertiserId { get; set; }
    public required string PublisherId { get; set; }
    public bool PublisherInitiated { get; set; }

    public string SenderId => PublisherInitiated ? PublisherId : AdvertiserId;
    public string RecipientId => PublisherInitiated ? AdvertiserId : PublisherId;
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
    public DateTime? CompletedAtUtc { get; set; }
    public DateTime? CancelledAtUtc { get; set; }
    public string? CancelledById { get; set; }
    public string? CancellationReason { get; set; }
    public long AdvertiserReadThrough { get; set; }
    public long PublisherReadThrough { get; set; }
}
