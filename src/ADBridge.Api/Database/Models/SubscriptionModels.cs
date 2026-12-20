// Подписки, объявления о площадках и внутренние уведомления.
namespace ADBridge.Api.Data;

public sealed class UserFollow
{
    public required string FollowerId { get; set; }
    public required string AuthorId { get; set; }
    public AppUser Author { get; set; } = null!;
}

public sealed class WorkspaceNotification
{
    public long Id { get; set; }
    public required string RecipientId { get; set; }
    public required string EventKey { get; set; }
    public required string Kind { get; set; }
    public Guid TargetId { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public bool IsRead { get; set; }
}

public sealed class PlacementAnnouncement
{
    public Guid Id { get; set; }
    public Guid PlacementId { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}
