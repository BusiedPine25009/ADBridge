// Адаптер C# для запуска C++-подбора и проверки JSON-ответа.
using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ADBridge.Api.Matching;

public sealed class PlacementMatcher(IConfiguration configuration)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(5);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
    };

    // Запускает отдельный процесс без оболочки, пишет JSON в stdin и читает stdout с тайм-аутом.
    public async Task<MatcherItem[]> RunAsync(MatcherInput input, CancellationToken cancellationToken)
    {
        var executable = configuration["PlacementMatcher:Path"]
            ?? Path.Combine(AppContext.BaseDirectory, "adbridge-matcher");
        using var process = new Process
        {
            StartInfo = new ProcessStartInfo
            {
                FileName = executable,
                UseShellExecute = false,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8
            }
        };
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(Timeout);
        var token = deadline.Token;

        try
        {
            if (!process.Start()) throw new MatcherException("Не удалось запустить модуль подбора.");
            var output = ReadOutputAsync(process.StandardOutput, token);
            var errorDrain = process.StandardError.BaseStream.CopyToAsync(Stream.Null, token);
            var send = WriteInputAsync(process.StandardInput.BaseStream, input, token);
            var exit = process.WaitForExitAsync(token);
            // Start both reads before writing so neither process blocks on a full pipe.
            await Task.WhenAll(send, output, errorDrain, exit).WaitAsync(token);

            if (process.ExitCode != 0) throw new MatcherException("Модуль подбора завершился с ошибкой.");
            var response = JsonSerializer.Deserialize<MatcherOutput>(await output, JsonOptions);
            return response?.Matches ?? throw new MatcherException("Модуль вернул неполный ответ.");
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new MatcherException("Подбор занял слишком много времени.", timedOut: true);
        }
        catch (JsonException)
        {
            throw new MatcherException("Модуль вернул некорректный JSON.");
        }
        catch (Exception error) when (error is IOException or Win32Exception or InvalidOperationException)
        {
            throw new MatcherException("Модуль подбора недоступен.");
        }
        finally
        {
            deadline.Cancel();
            try
            {
                if (!process.HasExited)
                {
                    process.Kill(entireProcessTree: true);
                    await process.WaitForExitAsync(CancellationToken.None);
                }
            }
            catch (InvalidOperationException)
            {
                // The process did not start or exited before it could be stopped.
            }
            catch (Win32Exception)
            {
                // The operating system can report a process that exited during termination.
            }
        }
    }

    // Сериализуем только структуру MatcherInput, закрывая stdin для завершения чтения в C++.
    private static async Task WriteInputAsync(Stream stream, MatcherInput input, CancellationToken token)
    {
        await using (stream)
        {
            await JsonSerializer.SerializeAsync(stream, input, JsonOptions, token);
        }
    }

    private static async Task<string> ReadOutputAsync(TextReader reader, CancellationToken token)
    {
        const int limit = 4 * 1024 * 1024;
        var result = new StringBuilder();
        var buffer = new char[4096];
        while (true)
        {
            var size = await reader.ReadAsync(buffer.AsMemory(), token);
            if (size == 0) return result.ToString();
            if (result.Length + size > limit) throw new MatcherException("Модуль вернул слишком большой ответ.");
            result.Append(buffer, 0, size);
        }
    }

    private sealed record MatcherOutput(MatcherItem[]? Matches);
}

public sealed record MatcherInput(MatcherRequest Request, MatcherPlacement[] Placements, int Limit);
public sealed record MatcherRequest(string? CityKey, string? CountryKey, string? Format, long? BudgetKzt, int? Days, int? StartDay, int? EndDay);
public sealed record MatcherPlacement(Guid Id, string? CityKey, string Format, long? PriceKzt, string PriceUnit, string? CountryKey, string? AudienceCountryKey, MatcherInterval[]? Bookings);
public sealed record MatcherInterval(int StartDay, int EndDay);
public sealed record MatcherItem(Guid Id, string[]? Reasons, string[]? Clarify, string? Availability);

public sealed class MatcherException(string message, bool timedOut = false) : Exception(message)
{
    public bool TimedOut { get; } = timedOut;
}
