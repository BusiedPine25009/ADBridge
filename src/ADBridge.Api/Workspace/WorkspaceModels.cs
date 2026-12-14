namespace ADBridge.Api.Data;

public sealed class Placement
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public required string Title { get; set; }
    public required string TitleKey { get; set; }
    public required string Description { get; set; }
    public required string City { get; set; }
    public required string CityKey { get; set; }
    public required string Format { get; set; }
    public long PriceKzt { get; set; }
    public bool IsPublished { get; set; } = true;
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
    public DateTime? CreatedAtUtc { get; set; }
}
