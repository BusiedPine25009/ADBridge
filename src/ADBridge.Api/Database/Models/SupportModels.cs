// Обращения поддержки, сообщения, вложения и события изменения статусов.
namespace ADBridge.Api.Data;

public sealed class SupportTicket
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public long Number { get; set; }
    public string? OwnerId { get; set; }
    public string? ContactEmail { get; set; }
    public string? AccessCodeHash { get; set; }
    public required string Category { get; set; }
    public required string Subject { get; set; }
    public string Status { get; set; } = "new";
    public string? PriorityOverride { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public DateTime WaitingSinceUtc { get; set; }
    public DateTime? FirstResponseAtUtc { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
    public AppUser? Owner { get; set; }
    public List<SupportMessage> Messages { get; } = [];
    public List<SupportEvent> Events { get; } = [];
}

public sealed class SupportMessage
{
    public Guid Id { get; set; }
    public Guid TicketId { get; set; }
    public required string SenderKind { get; set; }
    public string? AuthorId { get; set; }
    public required string Text { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public SupportTicket Ticket { get; set; } = null!;
    public List<SupportAttachment> Attachments { get; } = [];
}

public sealed class SupportAttachment
{
    public Guid PhotoId { get; set; }
    public Guid MessageId { get; set; }
    public int Position { get; set; }
    public SharedPhoto Photo { get; set; } = null!;
    public SupportMessage Message { get; set; } = null!;
}

public sealed class SupportEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TicketId { get; set; }
    public required string Kind { get; set; }
    public required string Value { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public SupportTicket Ticket { get; set; } = null!;
}
