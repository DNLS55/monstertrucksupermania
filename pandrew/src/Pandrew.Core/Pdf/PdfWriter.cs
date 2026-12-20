using System.Globalization;
using System.IO.Compression;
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
    private int _fontId;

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

    /// <summary>
    /// Adds a page showing a JPEG. With <paramref name="text"/>, an invisible, searchable text layer is laid exactly
    /// over the words. <paramref name="exactPage"/> keeps an original page size (in points), e.g. for scanned PDFs.
    /// </summary>
    public void AddJpegPage(PreparedImage img, PageSize size, double marginPt, OcrPage? text = null, (double W, double H)? exactPage = null)
    {
        if (_finished) throw new InvalidOperationException("The PDF is already finished.");
        var (pw, ph) = exactPage ?? PageFor(size, img.Width, img.Height);
        double margin = size == PageSize.FitPhoto || exactPage is not null ? 0 : marginPt;
        // A scan that is already page-shaped fills the page instead of shrinking inside margins.
        if (margin > 0 && Math.Abs((double)img.Width / img.Height - pw / ph) < 0.03) margin = 0;
        var (x, y, w, h) = Place(pw, ph, img.Width, img.Height, margin);
        bool hasText = text is { Lines.Count: > 0 };
        if (hasText) EnsureFont();

        int imgId = NewId();
        Begin(imgId);
        string colourSpace = JpegComponents(img.Jpeg) switch { 1 => "/DeviceGray", 4 => "/DeviceCMYK /Decode [1 0 1 0 1 0 1 0]", _ => "/DeviceRGB" };
        Raw($"<< /Type /XObject /Subtype /Image /Width {img.Width} /Height {img.Height} /ColorSpace {colourSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length {img.Jpeg.Length} >>\nstream\n");
        Bytes(img.Jpeg);
        Raw("\nendstream\nendobj\n");

        var cs = new StringBuilder($"q {F(w)} 0 0 {F(h)} {F(x)} {F(y)} cm /Im0 Do Q\n");
        if (hasText) TextLayer(cs, text!, x, y, w, h);
        var content = Deflate(Encoding.ASCII.GetBytes(cs.ToString()));
        int contentId = NewId();
        Begin(contentId);
        Raw($"<< /Length {content.Length} /Filter /FlateDecode >>\nstream\n");
        Bytes(content);
        Raw("\nendstream\nendobj\n");

        int pageId = NewId();
        Begin(pageId);
        Raw($"<< /Type /Page /Parent {PagesId} 0 R /MediaBox [0 0 {F(pw)} {F(ph)}] /Resources << /XObject << /Im0 {imgId} 0 R >>{(hasText ? $" /Font << /F0 {_fontId} 0 R >>" : "")} /ProcSet [/PDF /Text /ImageC /ImageB] >> /Contents {contentId} 0 R >>\nendobj\n");
        _pageIds.Add(pageId);
    }

    /// <summary>Invisible text (render mode 3), each word stretched to its box so selection and search line up.</summary>
    private static void TextLayer(StringBuilder cs, OcrPage page, double x0, double y0, double w, double h)
    {
        cs.Append("BT 3 Tr\n");
        foreach (var line in page.Lines)
        {
            for (int i = 0; i < line.Words.Count; i++)
            {
                var word = line.Words[i];
                string t = word.Text.Trim();
                if (t.Length == 0 || word.W <= 0 || word.H <= 0) continue;
                double fs = Math.Max(1, word.H * h);
                // With a following word on the line, the space is stretched over the gap, so selection runs on smoothly.
                bool more = i < line.Words.Count - 1 && line.Words[i + 1].X > word.X + word.W;
                string shown = more ? t + " " : t;
                double bw = (more ? line.Words[i + 1].X - word.X : word.W) * w;
                double tz = Math.Clamp(100 * bw / (fs * 0.5 * shown.Length), 1, 10000);
                double px = x0 + word.X * w;
                double py = y0 + (1 - word.Y - word.H) * h + 0.2 * fs;
                cs.Append($"/F0 {F(fs)} Tf {F(tz)} Tz 1 0 0 1 {F(px)} {F(py)} Tm <");
                foreach (byte b in Encoding.BigEndianUnicode.GetBytes(shown)) cs.Append(b.ToString("X2"));
                cs.Append("> Tj\n");
            }
        }
        cs.Append("ET\n");
    }

    private static byte[] Deflate(byte[] data)
    {
        using var ms = new MemoryStream();
        using (var z = new ZLibStream(ms, CompressionLevel.Optimal, leaveOpen: true)) z.Write(data);
        return ms.ToArray();
    }

    private void Stream(int id, string dict, byte[] raw)
    {
        var data = Deflate(raw);
        Begin(id);
        Raw($"<< {dict} /Length {data.Length} /Filter /FlateDecode >>\nstream\n");
        Bytes(data);
        Raw("\nendstream\nendobj\n");
    }

    /// <summary>Writes the invisible Unicode font once: Type0 / CIDFontType2, Identity-H, every code → one empty glyph.</summary>
    private void EnsureFont()
    {
        if (_fontId != 0) return;
        int type0 = NewId(), cidFont = NewId(), descriptor = NewId(), file = NewId(), cidToGid = NewId(), toUnicode = NewId();
        _fontId = type0;

        Stream(file, $"/Length1 {GlyphLessFont.Bytes.Length}", GlyphLessFont.Bytes);
        var map = new byte[65536 * 2];
        for (int i = 0; i < 65536; i++) map[2 * i + 1] = 1; // every CID → glyph 1
        Stream(cidToGid, "", map);
        var cmap = new StringBuilder();
        cmap.Append("/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n");
        cmap.Append("/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n");
        cmap.Append("/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n");
        cmap.Append("1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n");
        for (int block = 0; block < 256; block += 100)
        {
            int n = Math.Min(100, 256 - block);
            cmap.Append($"{n} beginbfrange\n");
            for (int hi = block; hi < block + n; hi++) cmap.Append($"<{hi:X2}00> <{hi:X2}FF> <{hi:X2}00>\n");
            cmap.Append("endbfrange\n");
        }
        cmap.Append("endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n");
        Stream(toUnicode, "", Encoding.ASCII.GetBytes(cmap.ToString()));

        Begin(descriptor);
        Raw("<< /Type /FontDescriptor /FontName /PandrewGlyphLess /Flags 5 /FontBBox [0 -200 500 800] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 800 /StemV 80 /FontFile2 " + file + " 0 R >>\nendobj\n");
        Begin(cidFont);
        Raw("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /PandrewGlyphLess /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor " + descriptor + " 0 R /DW 500 /CIDToGIDMap " + cidToGid + " 0 R >>\nendobj\n");
        Begin(type0);
        Raw("<< /Type /Font /Subtype /Type0 /BaseFont /PandrewGlyphLess /Encoding /Identity-H /DescendantFonts [" + cidFont + " 0 R] /ToUnicode " + toUnicode + " 0 R >>\nendobj\n");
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
