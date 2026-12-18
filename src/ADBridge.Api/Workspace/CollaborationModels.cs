namespace ADBridge.Api.Data;

public sealed class DealMessage
{
    public long Id { get; set; }
    public Guid DealId { get; set; }
    public required string SenderId { get; set; }
    public Guid ClientId { get; set; }
    public required string Text { get; set; }
    public bool IsSystem { get; set; }
    public DateTime SentAtUtc { get; set; }
    public AppUser Sender { get; set; } = null!;
    public List<ChatAttachment> Attachments { get; } = [];
}

public sealed class ChatAttachment
{
    public Guid Id { get; set; }
    public long MessageId { get; set; }
    public required string Name { get; set; }
    public required string ContentType { get; set; }
    public int Position { get; set; }
    public DealMessage Message { get; set; } = null!;
}

public sealed class DealSubmission
{
    public Guid Id { get; set; }
    public Guid DealId { get; set; }
    public Guid? PhotoId { get; set; }
    public string? Link { get; set; }
    public string? Comment { get; set; }
    public DateTime SubmittedAtUtc { get; set; }
    public string? Decision { get; set; }
    public string? Feedback { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
    public PlacementDeal Deal { get; set; } = null!;
    public SharedPhoto? Photo { get; set; }
    public List<DealSubmissionPhoto> ExtraPhotos { get; } = [];
}

public sealed class DealSubmissionPhoto
{
    public Guid PhotoId { get; set; }
    public Guid SubmissionId { get; set; }
    public int Position { get; set; }
    public DealSubmission Submission { get; set; } = null!;
    public SharedPhoto Photo { get; set; } = null!;
}

public sealed class DealReview
{
    public Guid DealId { get; set; }
    public required string AuthorId { get; set; }
    public required string RecipientId { get; set; }
    public int Rating { get; set; }
    public required string Text { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public AppUser Author { get; set; } = null!;
}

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

public sealed class SharedPhoto
{
    public Guid Id { get; set; }
    public required string ContentType { get; set; }
}
