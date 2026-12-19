using System.Globalization;
using System.Text;

namespace Pandrew.Core.Pdf;

public enum PageSize { FitPhoto, A4, Letter }

/// <summary>
/// A small, dependency-free PDF 1.4 writer that streams JPEG photos to disk page by page,
/// so big batches never need the whole PDF in memory.
/// </summary>
public sealed class PdfWriter : IDisposable
{
    private readonly Stream _s;
    private readonly List<long> _offsets = new() { 0 };   // object 0 is the free head
    private readonly List<int> _pageIds = new();
    private readonly string _title;
    private bool _finished;
    private long _pos;

    private const int CatalogId = 1, PagesId = 2, InfoId = 3;

    public PdfWriter(Stream output, string title)
    {
        _s = output;
        _title = title;
        // Reserve ids 1–3; they are written at the end.
        _offsets.AddRange(new long[] { 0, 0, 0 });
        Bytes(new byte[] { (byte)'%', (byte)'P', (byte)'D', (byte)'F', (byte)'-', (byte)'1', (byte)'.', (byte)'4', 10, (byte)'%', 0xE2, 0xE3, 0xCF, 0xD3, 10 });
    }

    public int PageCount => _pageIds.Count;

    private void Bytes(byte[] b) { _s.Write(b); _pos += b.Length; }
    private void Raw(string s) { if (s.Length > 0) Bytes(Encoding.ASCII.GetBytes(s)); }
    private static string F(double d) => d.ToString("0.###", CultureInfo.InvariantCulture);

    private int NewId() { _offsets.Add(0); return _offsets.Count - 1; }
    private void Begin(int id) { _offsets[id] = _pos; Raw($"{id} 0 obj\n"); }

    /// <summary>Page size in points for a photo, honouring its orientation.</summary>
    public static (double W, double H) PageFor(PageSize size, int imgW, int imgH)
    {
        bool landscape = imgW > imgH;
        (double w, double h) = size switch
        {
            PageSize.A4 => (595.276, 841.89),
            PageSize.Letter => (612.0, 792.0),
            _ => (0.0, 0.0),
        };
        if (size == PageSize.FitPhoto)
        {
            // Photo-shaped page whose long side is A4's long side.
            double scale = 841.89 / Math.Max(imgW, imgH);
            return (imgW * scale, imgH * scale);
        }
        return landscape ? (h, w) : (w, h);
    }

    /// <summary>Where the photo goes on the page: fitted inside the margins, centred.</summary>
    public static (double X, double Y, double W, double H) Place(double pageW, double pageH, int imgW, int imgH, double margin)
    {
        double aw = Math.Max(1, pageW - 2 * margin), ah = Math.Max(1, pageH - 2 * margin);
        double s = Math.Min(aw / imgW, ah / imgH);
        double w = imgW * s, h = imgH * s;
        return ((pageW - w) / 2, (pageH - h) / 2, w, h);
    }

    public void AddJpegPage(PreparedImage img, PageSize size, double marginPt)
    {
        if (_finished) throw new InvalidOperationException("The PDF is already finished.");
        var (pw, ph) = PageFor(size, img.Width, img.Height);
        double margin = size == PageSize.FitPhoto ? 0 : marginPt;
        var (x, y, w, h) = Place(pw, ph, img.Width, img.Height, margin);

        int imgId = NewId();
        Begin(imgId);
        string colourSpace = JpegComponents(img.Jpeg) switch { 1 => "/DeviceGray", 4 => "/DeviceCMYK /Decode [1 0 1 0 1 0 1 0]", _ => "/DeviceRGB" };
        Raw($"<< /Type /XObject /Subtype /Image /Width {img.Width} /Height {img.Height} /ColorSpace {colourSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length {img.Jpeg.Length} >>\nstream\n");
        Bytes(img.Jpeg);
        Raw("\nendstream\nendobj\n");

        var content = Encoding.ASCII.GetBytes($"q {F(w)} 0 0 {F(h)} {F(x)} {F(y)} cm /Im0 Do Q\n");
        int contentId = NewId();
        Begin(contentId);
        Raw($"<< /Length {content.Length} >>\nstream\n");
        Bytes(content);
        Raw("\nendstream\nendobj\n");

        int pageId = NewId();
        Begin(pageId);
        Raw($"<< /Type /Page /Parent {PagesId} 0 R /MediaBox [0 0 {F(pw)} {F(ph)}] /Resources << /XObject << /Im0 {imgId} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents {contentId} 0 R >>\nendobj\n");
        _pageIds.Add(pageId);
    }

    /// <summary>The number of colour components in a JPEG, from its start-of-frame marker (3 if not found).</summary>
    public static int JpegComponents(byte[] j)
    {
        int i = 2;
        while (i + 9 < j.Length)
        {
            if (j[i] != 0xFF) { i++; continue; }
            byte m = j[i + 1];
            if (m == 0xFF) { i++; continue; }
            if (m is 0xD8 or 0x01 || m is >= 0xD0 and <= 0xD7) { i += 2; continue; }
            int len = (j[i + 2] << 8) | j[i + 3];
            if (m is >= 0xC0 and <= 0xCF && m is not 0xC4 and not 0xC8 and not 0xCC) return j[i + 9];
            if (m == 0xDA) break;
            i += 2 + len;
        }
        return 3;
    }

    private static string PdfText(string s)
    {
        var sb = new StringBuilder("<FEFF");
        foreach (byte b in Encoding.BigEndianUnicode.GetBytes(s)) sb.Append(b.ToString("X2"));
        return sb.Append('>').ToString();
    }

    public void Finish()
    {
        if (_finished) return;
        if (_pageIds.Count == 0) throw new InvalidOperationException("A PDF needs at least one page.");
        _finished = true;

        Begin(PagesId);
        Raw($"<< /Type /Pages /Count {_pageIds.Count} /Kids [{string.Join(" ", _pageIds.Select(p => $"{p} 0 R"))}] >>\nendobj\n");
        Begin(CatalogId);
        Raw($"<< /Type /Catalog /Pages {PagesId} 0 R >>\nendobj\n");
        Begin(InfoId);
        string date = DateTime.UtcNow.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture);
        Raw($"<< /Title {PdfText(_title)} /Producer {PdfText("Pandrew")} /Creator {PdfText("Pandrew – HEIC to PDF")} /CreationDate (D:{date}Z) >>\nendobj\n");

        long xref = _pos;
        var sb = new StringBuilder();
        sb.Append($"xref\n0 {_offsets.Count}\n");
        sb.Append("0000000000 65535 f \n");
        for (int i = 1; i < _offsets.Count; i++) sb.Append(_offsets[i].ToString("D10", CultureInfo.InvariantCulture)).Append(" 00000 n \n");
        sb.Append($"trailer\n<< /Size {_offsets.Count} /Root {CatalogId} 0 R /Info {InfoId} 0 R >>\nstartxref\n{xref}\n%%EOF\n");
        Raw(sb.ToString());
        _s.Flush();
    }

    public void Dispose()
    {
        // The stream belongs to the caller.
    }
}
