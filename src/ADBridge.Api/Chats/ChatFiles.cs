// Проверка форматов и безопасная выдача файлов переписки участникам.
using System.Security.Claims;
using System.Text;
using System.Text.RegularExpressions;
using ADBridge.Api.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Workspace;

internal static class ChatFiles
{
    public const int CountLimit = 3;
    public static readonly RequestSizeLimitAttribute RequestLimit = new(16 * 1024 * 1024);

    public static async Task<IResult> Download(Guid id, AppDbContext db, ClaimsPrincipal user, PhotoStorage storage,
        HttpContext context, CancellationToken ct)
    {
        var current = user.FindFirstValue(ClaimTypes.NameIdentifier)!;
        var file = await db.Set<ChatAttachment>().AsNoTracking().SingleOrDefaultAsync(item => item.Id == id &&
            db.PlacementDeals.Any(deal => deal.Id == item.Message.DealId &&
                (deal.Offer.AdvertiserId == current || deal.Offer.PublisherId == current)), ct);
        if (file is null) return Results.NotFound();
        context.Response.Headers.CacheControl = "private, no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        try
        {
            return Results.File(storage.Open(file.Id), file.ContentType,
                fileDownloadName: file.ContentType == "application/pdf" ? file.Name : null);
        }
        catch (IOException) { return Results.NotFound(); }
    }

    public static string SafeName(string value)
    {
        var name = new string(Path.GetFileName(value.Replace('\\', '/'))
            .Where(ch => !char.IsControl(ch) && char.GetUnicodeCategory(ch) != System.Globalization.UnicodeCategory.Format)
            .Take(140).ToArray()).Trim();
        return name.Length == 0 ? "Файл" : name;
    }

    public static string? DetectType(IFormFile file)
    {
        if (file.Length is < 1 or > PhotoStorage.MaxFileBytes) return null;
        using var stream = file.OpenReadStream();
        Span<byte> header = stackalloc byte[8];
        if (stream.ReadAtLeast(header, header.Length, throwOnEndOfStream: false) == header.Length &&
            header[..5].SequenceEqual("%PDF-"u8))
        {
            if (header[5] is not ((byte)'1' or (byte)'2') || header[6] != (byte)'.' ||
                header[7] is < (byte)'0' or > (byte)'9') return null;
            var tail = new byte[(int)Math.Min(file.Length, 1024)];
            stream.Seek(-tail.Length, SeekOrigin.End);
            stream.ReadExactly(tail);
            var match = Regex.Match(Encoding.ASCII.GetString(tail), @"startxref\s+([0-9]{1,8})\s+%%EOF\s*\z");
            if (!match.Success || !long.TryParse(match.Groups[1].Value, out var position) ||
                position < 8 || position > file.Length - header.Length) return null;
            stream.Seek(position, SeekOrigin.Begin);
            var prefix = new byte[(int)Math.Min(file.Length - position, 40)];
            stream.ReadExactly(prefix);
            return prefix.AsSpan().StartsWith("xref"u8) ||
                Regex.IsMatch(Encoding.ASCII.GetString(prefix), @"^\d+\s+\d+\s+obj")
                ? "application/pdf" : null;
        }
        return PhotoStorage.ReadContentType(file);
    }
}
