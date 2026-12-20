// Жалобы, личные блокировки и журнал действий модераторов.
namespace ADBridge.Api.Data;

public sealed class UserBlock
{
    public required string BlockerId { get; set; }
    public required string BlockedId { get; set; }
}

public sealed class ModerationReport
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string ReporterId { get; set; }
    public required string TargetKind { get; set; }
    public required string TargetId { get; set; }
    public required string TargetOwnerId { get; set; }
    public required string TargetTitle { get; set; }
    public required string Reason { get; set; }
    public string? Description { get; set; }
    public string Status { get; set; } = "new";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public string? ModeratorId { get; set; }
    public string? Resolution { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public sealed class ModerationAction
{
    public long Id { get; set; }
    public required string ModeratorId { get; set; }
    public required string TargetKind { get; set; }
    public required string TargetId { get; set; }
    public required string Operation { get; set; }
    public required string Reason { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
