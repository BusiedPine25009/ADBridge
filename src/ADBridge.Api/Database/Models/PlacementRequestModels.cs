// Модели площадок, рекламных заявок и связанных фотографий.
namespace ADBridge.Api.Data;

public sealed class Placement
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public required string Title { get; set; }
    public required string TitleKey { get; set; }
    public string? Description { get; set; }
    public string? City { get; set; }
    public string? CityKey { get; set; }
    public string? Format { get; set; }
    public string? Country { get; set; }
    public string? Address { get; set; }
    public long? PriceKzt { get; set; }
    public bool IsPublished { get; set; }
    public bool WasPublished { get; set; }
    public bool IsArchived { get; set; }
    public string? ModerationReason { get; set; }
    public DateTime? DeletedAtUtc { get; set; }
    public List<RecordPhoto> Photos { get; } = [];
}

public sealed class AdRequest
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public string? City { get; set; }
    public string? Country { get; set; }
    public string? Format { get; set; }
    public long? BudgetKzt { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public bool IsCancelled { get; set; }
    public bool IsArchived { get; set; }
    public string? ModerationReason { get; set; }
    public DateTime? DeletedAtUtc { get; set; }
    public List<RecordPhoto> Photos { get; } = [];
    public DateTime? CreatedAtUtc { get; set; }
    public string? Audience { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
}

public sealed class RecordPhoto
{
    public Guid Id { get; set; }
    public Guid StorageId { get; set; }
    public Guid? PlacementId { get; set; }
    public Placement? Placement { get; set; }
    public Guid? AdRequestId { get; set; }
    public AdRequest? AdRequest { get; set; }
    public required string ContentType { get; set; }
    public int Position { get; set; }
}
