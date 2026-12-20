// Справочник городов Казахстана и нормализация названий для форм и подбора.
namespace ADBridge.Api.Workspace;

internal static class RequestGeography
{
    public const string Kazakhstan = "Казахстан";

    public static readonly City[] Cities =
    [
        new("Алматы", ["Алма-Ата", "Алма Ата", "Almaty"]),
        new("Астана", ["Нур-Султан", "Нур Султан", "Нурсултан", "Astana", "Nur-Sultan"]),
        new("Шымкент", ["Чимкент", "Shymkent"]),
        new("Караганда", ["Қарағанды", "Караганды", "Karaganda"]),
        new("Актобе", ["Актюбинск", "Ақтөбе", "Aktobe"]),
        new("Тараз", ["Джамбул", "Жамбыл", "Taraz"]),
        new("Павлодар", ["Pavlodar"]),
        new("Усть-Каменогорск", ["Өскемен", "Оскемен", "Ust-Kamenogorsk", "Oskemen"]),
        new("Семей", ["Семипалатинск", "Semey"]),
        new("Костанай", ["Кустанай", "Қостанай", "Kostanay"]),
        new("Кызылорда", ["Қызылорда", "Кзыл-Орда", "Kyzylorda"]),
        new("Уральск", ["Орал", "Oral", "Uralsk"]),
        new("Атырау", ["Гурьев", "Atyrau"]),
        new("Актау", ["Ақтау", "Шевченко", "Aktau"]),
        new("Петропавловск", ["Петропавл", "Petropavl"]),
        new("Кокшетау", ["Көкшетау", "Кокчетав", "Kokshetau"]),
        new("Туркестан", ["Түркістан", "Turkistan"]),
        new("Талдыкорган", ["Талдықорған", "Taldykorgan"]),
        new("Конаев", ["Қонаев", "Капчагай", "Капшагай", "Qonaev"])
    ];

    private static readonly Dictionary<string, string> CityNames = Cities
        .SelectMany(city => city.Aliases.Prepend(city.Name).Select(alias => (Key(alias), city.Name)))
        .ToDictionary(entry => entry.Item1, entry => entry.Name);

    public static string? Clean(string? value) => string.IsNullOrWhiteSpace(value)
        ? null : string.Join(' ', value.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    public static string? CityName(string? value)
    {
        var clean = Clean(value);
        return clean is null ? null : CityNames.GetValueOrDefault(Key(clean), clean);
    }

    public static string Key(string value) => Clean(value)!.ToUpperInvariant();

    public static string? CountryName(string? value)
    {
        var clean = Clean(value);
        return clean is not null && Key(clean) is "KZ" or "KAZAKHSTAN" or "ҚАЗАҚСТАН" or "КАЗАХСТАН"
            ? Kazakhstan : clean;
    }

    internal sealed record City(string Name, string[] Aliases);
}
