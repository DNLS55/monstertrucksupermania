namespace Pandrew.Core.Documents;

/// <summary>A PDF page drawn as a picture, with the page's size in points.</summary>
public sealed record RenderedPage(byte[] Picture, double WidthPt, double HeightPt);

/// <summary>Draws PDF pages as pictures. Pandrew's Windows app uses the PDF renderer built into Windows.</summary>
public interface IPdfRasterizer
{
    RenderedPage Render(string pdfPath, int pageIndex, int longSidePx);
}

/// <summary>Turns one kind of file (Word, Excel, a web page…) into a PDF.</summary>
public interface IDocumentConverter
{
    /// <summary>Shown to the user, e.g. "Microsoft Word".</summary>
    string Name { get; }
    bool IsAvailable { get; }
    bool CanConvert(string extension);
    /// <summary>Writes <paramref name="outputPdf"/>, or throws with a message a person can read.</summary>
    void Convert(string input, string outputPdf, CancellationToken ct);
}

/// <summary>The helpers an All-to-PDF run may use. Each is optional; without them Pandrew still handles pictures and PDFs.</summary>
public sealed class DocumentToolkit
{
    public ITextRecognizer? Ocr { get; init; }
    public IPdfRasterizer? Rasterizer { get; init; }
    /// <summary>Tried in order; the first that succeeds wins.</summary>
    public IReadOnlyList<IDocumentConverter> Converters { get; init; } = Array.Empty<IDocumentConverter>();
    /// <summary>Lines for the log (which converter was used, why one failed).</summary>
    public Action<string>? Log { get; init; }
}
