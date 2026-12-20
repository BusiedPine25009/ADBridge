// Нормализация поискового текста для сравнения без учёта регистра и лишних пробелов.
namespace ADBridge.Api.Workspace;

internal static class SearchText
{
    public static string Normalize(string? text) =>
        string.Join(' ', (text ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    public static bool Matches(string? query, params string?[] fields)
    {
        var needle = Normalize(query);
        return needle.Length == 0 || fields.Any(field => Normalize(field).Contains(needle, StringComparison.OrdinalIgnoreCase));
    }
}
