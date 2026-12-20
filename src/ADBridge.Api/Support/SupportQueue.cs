// Адаптер C# к C++-очереди поддержки с контрольным расчётом и резервным результатом.
using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace ADBridge.Api.Support;

internal sealed class SupportQueue(IConfiguration config, ILogger<SupportQueue> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // Передаём минимальный JSON через stdin, проверяем итог C++ относительно правил C# и возвращаем источник расчёта.
    public async Task<(QueueAnalysis Analysis, string Source)> AnalyzeAsync(QueueInput input, CancellationToken cancellationToken)
    {
        var fallback = SupportRules.Analyze(input);
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(TimeSpan.FromSeconds(3));
        var token = deadline.Token;
        using var process = new Process { StartInfo = new ProcessStartInfo
        {
            FileName = config["Support:Executable"] ?? Path.Combine(AppContext.BaseDirectory, "adbridge-support"),
            UseShellExecute = false, RedirectStandardInput = true, RedirectStandardOutput = true,
            RedirectStandardError = true, CreateNoWindow = true
        } };
        try
        {
            if (!process.Start()) throw new InvalidOperationException("Support module did not start.");
            var output = ReadLimitedAsync(process.StandardOutput, token);
            var errors = ReadLimitedAsync(process.StandardError, token);
            await using (var stream = process.StandardInput.BaseStream)
                await JsonSerializer.SerializeAsync(stream, input, Json, token);
            await process.WaitForExitAsync(token);
            var text = await output;
            await errors;
            if (process.ExitCode != 0) throw new InvalidOperationException("Support module failed.");
            var result = JsonSerializer.Deserialize<QueueAnalysis>(text, Json);
            if (!Valid(result, fallback)) throw new InvalidOperationException("Invalid support module result.");
            return (result!, "cpp");
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested &&
            error is OperationCanceledException or IOException or JsonException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            logger.LogWarning("Support module unavailable or invalid; using the local queue rules ({Type}).", error.GetType().Name);
            return (fallback, "fallback");
        }
        finally
        {
            deadline.Cancel();
            try { if (!process.HasExited) { process.Kill(entireProcessTree: true); await process.WaitForExitAsync(CancellationToken.None); } }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
        }
    }

    private static bool Valid(QueueAnalysis? result, QueueAnalysis expected)
    {
        if (result?.Items is null || result.Stats is null || !result.Items.SequenceEqual(expected.Items)) return false;
        var stats = result.Stats;
        static bool Same(Dictionary<string, int>? left, Dictionary<string, int> right) =>
            left is not null && left.Count == right.Count && right.All(pair => left.GetValueOrDefault(pair.Key, -1) == pair.Value);
        static bool Close(double? left, double? right) => left is null ? right is null : right is not null && Math.Abs(left.Value - right.Value) < 0.000001;
        return Same(stats.CategoryCounts, expected.Stats.CategoryCounts) && Same(stats.StatusCounts, expected.Stats.StatusCounts) &&
            stats.OverdueCount == expected.Stats.OverdueCount && Close(stats.AverageResponseMinutes, expected.Stats.AverageResponseMinutes) &&
            Close(stats.AverageResolutionMinutes, expected.Stats.AverageResolutionMinutes);
    }

    private static async Task<string> ReadLimitedAsync(TextReader reader, CancellationToken token)
    {
        var builder = new StringBuilder();
        var buffer = new char[4096];
        while (true)
        {
            var count = await reader.ReadAsync(buffer.AsMemory(), token);
            if (count == 0) return builder.ToString();
            if (builder.Length + count > 4 * 1024 * 1024) throw new InvalidOperationException("Support output exceeds limit.");
            builder.Append(buffer, 0, count);
        }
    }
}
