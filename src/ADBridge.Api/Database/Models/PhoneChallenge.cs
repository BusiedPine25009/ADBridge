// Параметры подтверждения телефонного номера: хеш кода, сроки и счётчики попыток.
namespace ADBridge.Api.Data;

public sealed class PhoneChallenge
{
    public required string Number { get; set; }
    public required string Subject { get; set; }
    public Guid Nonce { get; set; }
    public required string Digest { get; set; }
    public DateTime ExpiresUtc { get; set; }
    public DateTime SentUtc { get; set; }
    public DateTime WindowUtc { get; set; }
    public int SendCount { get; set; }
    public int FailedAttempts { get; set; }
    public bool Used { get; set; }
}
