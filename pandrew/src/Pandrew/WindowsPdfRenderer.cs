using Pandrew.Core.Documents;
using Windows.Data.Pdf;
using Windows.Storage;
using Windows.Storage.Streams;

namespace Pandrew;

/// <summary>Draws PDF pages with the PDF renderer built into Windows (the one Edge's ancestors used).</summary>
internal sealed class WindowsPdfRenderer : IPdfRasterizer
{
    private string? _path;
    private PdfDocument? _doc;
    private readonly object _lock = new();

    public static PdfDocument Load(string path)
    {
        var file = StorageFile.GetFileFromPathAsync(Path.GetFullPath(path)).AsTask().GetAwaiter().GetResult();
        return PdfDocument.LoadFromFileAsync(file).AsTask().GetAwaiter().GetResult();
    }

    public RenderedPage Render(string pdfPath, int pageIndex, int longSidePx)
    {
        lock (_lock)
        {
            if (_path != pdfPath) { _doc = Load(pdfPath); _path = pdfPath; }
            return RenderPage(_doc!, pageIndex, longSidePx);
        }
    }

    public static RenderedPage RenderPage(PdfDocument doc, int pageIndex, int longSidePx)
    {
        using var page = doc.GetPage((uint)pageIndex);
        var size = page.Size; // device-independent pixels (1/96 inch), rotation applied
        double scale = longSidePx / Math.Max(size.Width, size.Height);
        using var stream = new InMemoryRandomAccessStream();
        page.RenderToStreamAsync(stream, new PdfPageRenderOptions
        {
            DestinationWidth = (uint)Math.Max(1, Math.Round(size.Width * scale)),
            DestinationHeight = (uint)Math.Max(1, Math.Round(size.Height * scale)),
            BackgroundColor = Windows.UI.Color.FromArgb(255, 255, 255, 255),
        }).AsTask().GetAwaiter().GetResult();
        using var ms = new MemoryStream();
        stream.Seek(0);
        stream.AsStreamForRead().CopyTo(ms);
        return new RenderedPage(ms.ToArray(), size.Width * 72 / 96, size.Height * 72 / 96);
    }
}
