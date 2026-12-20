// Метаданные общих фотографий; сами файлы сохраняются в каталоге photos.
namespace ADBridge.Api.Data;

public sealed class SharedPhoto
{
    public Guid Id { get; set; }
    public required string ContentType { get; set; }
}
