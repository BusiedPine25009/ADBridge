// Файловое хранилище с безопасными именами, ограничениями размера и фактического типа изображения.
using SkiaSharp;

namespace ADBridge.Api.Workspace;

internal sealed class PhotoStorage(string root, ILogger<PhotoStorage> logger)
{
    public const int MaxPhotos = 5;
    public const int MaxFileBytes = 5 * 1024 * 1024;
    // Проверяем фактический формат и декодирование изображения, размер и разрешение.
    public static string? ReadContentType(IFormFile file)
    {
        if (file.Length is < 1 or > MaxFileBytes) return null;
        using var stream = file.OpenReadStream();
        using var codec = SKCodec.Create(stream);
        if (codec is null) return null;
        var mimeType = codec.EncodedFormat switch
        {
            SKEncodedImageFormat.Jpeg => "image/jpeg",
            SKEncodedImageFormat.Png => "image/png",
            SKEncodedImageFormat.Webp => "image/webp",
            _ => null
        };
        var info = codec.Info;
        if (mimeType is null || info.Width < 1 || info.Height < 1 || (long)info.Width * info.Height > 36_000_000)
            return null;
        using var bitmap = new SKBitmap(info.Width, info.Height, SKColorType.Rgba8888, SKAlphaType.Premul);
        return codec.GetPixels(bitmap.Info, bitmap.GetPixels()) == SKCodecResult.Success ? mimeType : null;
    }

    private string PathFor(Guid id) => Path.Combine(root, id.ToString("N"));

    public async Task<Guid> WriteAsync(IFormFile file, CancellationToken ct)
    {
        Directory.CreateDirectory(root);
        var storageId = Guid.NewGuid();
        try
        {
            await using var output = new FileStream(PathFor(storageId), FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true);
            await file.CopyToAsync(output, ct);
            return storageId;
        }
        catch
        {
            Remove([storageId]);
            throw;
        }
    }

    public FileStream Open(Guid id) =>
        new(PathFor(id), FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete, 81920, useAsync: true);

    public void Remove(IEnumerable<Guid> ids)
    {
        foreach (var id in ids)
        {
            try { File.Delete(PathFor(id)); }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                logger.LogWarning(error, "Could not remove photo {StorageId}", id);
            }
        }
    }
}
