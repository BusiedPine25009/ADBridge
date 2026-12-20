// Сообщения участников сделок, признаки системных событий и метаданные вложений.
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
