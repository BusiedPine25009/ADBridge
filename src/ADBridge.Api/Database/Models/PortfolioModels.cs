// Записи портфолио пользователя и связи с опубликованными площадками.
namespace ADBridge.Api.Data;

public sealed class PortfolioEntry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public Guid? PlacementId { get; set; }
    public Guid? PhotoId { get; set; }
    public Placement? Placement { get; set; }
    public SharedPhoto? Photo { get; set; }
}
