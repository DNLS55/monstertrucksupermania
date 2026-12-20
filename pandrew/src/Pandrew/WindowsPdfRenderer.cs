using Pandrew.Core.Documents;
using Windows.Data.Pdf;
using Windows.Storage.Streams;

namespace Pandrew;

/// <summary>Draws PDF pages with the PDF renderer built into Windows (the one Edge's ancestors used).</summary>
internal sealed class WindowsPdfRenderer : IPdfRasterizer
{
    private string? _key;
    private PdfDocument? _doc;
    private readonly object _lock = new();

    /// <summary>Reads the file into memory first, so the user's PDF is never kept locked.</summary>
    public static PdfDocument Load(string path)
    {
        var bytes = File.ReadAllBytes(path);
        var stream = new InMemoryRandomAccessStream();
        using (var writer = new DataWriter(stream.GetOutputStreamAt(0)))
        {
            writer.WriteBytes(bytes);
            writer.StoreAsync().AsTask().GetAwaiter().GetResult();
            writer.FlushAsync().AsTask().GetAwaiter().GetResult();
            writer.DetachStream();
        }
        stream.Seek(0);
        return PdfDocument.LoadFromStreamAsync(stream).AsTask().GetAwaiter().GetResult();
    }

    public RenderedPage Render(string pdfPath, int pageIndex, int longSidePx)
    {
        lock (_lock)
        {
            // Keyed on size and time as well as the name: a file replaced since the last run is read again.
            var fi = new FileInfo(pdfPath);
            string key = $"{fi.FullName}|{fi.Length}|{fi.LastWriteTimeUtc.Ticks}";
            if (_key != key) { _doc = null; _doc = Load(pdfPath); _key = key; }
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
