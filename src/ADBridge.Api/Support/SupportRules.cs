// Правила очереди поддержки на C#: проверка результата C++ и резервная сортировка.
using ADBridge.Api.Data;

namespace ADBridge.Api.Support;

internal static class SupportRules
{
    public static readonly string[] Categories = ["login", "access", "appeal", "technical", "deal", "platform", "other"];
    public static readonly string[] Statuses = ["new", "review", "waiting", "resolved", "closed"];
    public static readonly string[] Priorities = ["low", "normal", "high", "critical"];

    public static bool Open(string status) => status is "new" or "review" or "waiting";
    public static bool NeedsSupport(string status) => status is "new" or "review";
    public static long Seconds(DateTime time) => new DateTimeOffset(DateTime.SpecifyKind(time, DateTimeKind.Utc)).ToUnixTimeSeconds();
    public static QueueTicket Input(SupportTicket ticket) => new(ticket.Id.ToString(), ticket.Category, ticket.Status,
        ticket.PriorityOverride, Seconds(ticket.CreatedAtUtc), Seconds(ticket.WaitingSinceUtc),
        ticket.FirstResponseAtUtc is { } answered ? Seconds(answered) : null,
        ticket.ResolvedAtUtc is { } resolved ? Seconds(resolved) : null);

    // Same rules as the standalone module, also used to verify its result and recover if unavailable.
    // Сортировка и статистика по переданным данным; резервный расчёт использует те же правила, что C++.
    public static QueueAnalysis Analyze(QueueInput input)
    {
        var ranked = input.Tickets.Select(ticket =>
        {
            var age = NeedsSupport(ticket.Status) ? Math.Max(0, input.Now - ticket.WaitingSince) : 0;
            var baseline = ticket.Category is "login" or "access" or "appeal" or "deal" ? 2 : ticket.Category == "other" ? 0 : 1;
            var recommended = Math.Min(3, baseline + (int)Math.Min(3, age / 86400));
            var effective = ticket.PriorityOverride is { } manual ? Array.IndexOf(Priorities, manual) : recommended;
            long[] limits = [172800, 86400, 43200, 14400];
            var overdue = NeedsSupport(ticket.Status) && age >= limits[effective];
            return new { Ticket = ticket, Effective = effective, Item = new QueueItem(ticket.Id, Priorities[recommended], Priorities[effective], overdue) };
        }).OrderBy(item => NeedsSupport(item.Ticket.Status) ? 0 : item.Ticket.Status == "waiting" ? 1 : 2)
          .ThenByDescending(item => item.Effective).ThenByDescending(item => item.Item.Overdue)
          .ThenBy(item => item.Ticket.WaitingSince).ThenBy(item => item.Ticket.Id, StringComparer.Ordinal).ToArray();
        var categoryCounts = Categories.ToDictionary(category => category, category => input.Tickets.Count(ticket => ticket.Category == category));
        var statusCounts = Statuses.ToDictionary(status => status, status => input.Tickets.Count(ticket => ticket.Status == status));
        static double? Average(IEnumerable<long> durations)
        {
            var values = durations.ToArray();
            return values.Length == 0 ? null : values.Average() / 60.0;
        }
        return new QueueAnalysis(ranked.Select(item => item.Item).ToArray(), new QueueStats(categoryCounts, statusCounts,
            ranked.Count(item => item.Item.Overdue),
            Average(input.Tickets.Where(ticket => ticket.FirstResponseAt.HasValue).Select(ticket => ticket.FirstResponseAt!.Value - ticket.CreatedAt)),
            Average(input.Tickets.Where(ticket => ticket.ResolvedAt.HasValue).Select(ticket => ticket.ResolvedAt!.Value - ticket.CreatedAt))));
    }
}

internal sealed record QueueInput(long Now, QueueTicket[] Tickets);
internal sealed record QueueTicket(string Id, string Category, string Status, string? PriorityOverride,
    long CreatedAt, long WaitingSince, long? FirstResponseAt, long? ResolvedAt);
internal sealed record QueueItem(string Id, string RecommendedPriority, string EffectivePriority, bool Overdue);
internal sealed record QueueStats(Dictionary<string, int> CategoryCounts, Dictionary<string, int> StatusCounts,
    int OverdueCount, double? AverageResponseMinutes, double? AverageResolutionMinutes);
internal sealed record QueueAnalysis(QueueItem[] Items, QueueStats Stats);
