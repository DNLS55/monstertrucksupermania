using System.Drawing.Drawing2D;
using Pandrew.Core;
using Pandrew.Core.Documents;

namespace Pandrew;

/// <summary>A file in the list: a photo, a PDF, an office document, a web page, a text file or an e-mail.</summary>
internal sealed class PhotoItem
{
    public PhotoItem(string path) => Path = path;
    public string Path { get; }
    public string Name => System.IO.Path.GetFileName(Path);
    public int Rotation { get; set; }
    public Bitmap? Thumb { get; set; }
    public int ThumbRotation { get; set; } = -1;
    public string Info { get; set; } = "reading…";
    public string? Error { get; set; }
    public bool Removed { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public override string ToString() => Name;
}

/// <summary>Loads thumbnails two at a time in the background.</summary>
internal sealed class ThumbLoader
{
    private readonly SemaphoreSlim _gate = new(2);
    private readonly Control _owner;
    private readonly Action _changed;

    public ThumbLoader(Control owner, Action changed) { _owner = owner; _changed = changed; }

    public void Load(PhotoItem item, int px)
    {
        int rotation = item.Rotation;
        Task.Run(async () =>
        {
            await _gate.WaitAsync();
            try
            {
                long bytes = new FileInfo(item.Path).Length;
                var fmt = Imaging.SniffFile(item.Path);
                if (fmt == SniffedFormat.Unknown)
                {
                    var (thumb, kind) = DocThumbs.Make(item.Path, px);
                    return (thumb, (string?)null, bytes, kind);
                }
                var p = Imaging.Preview(item.Path, (uint)px, rotation);
                using var ms = new MemoryStream(p.Jpeg);
                var bmp = new Bitmap(ms);
                int pages = Imaging.CountPages(item.Path);
                return (bmp, (string?)null, bytes, FormatName(fmt) + (pages > 1 ? $" · {pages} pages" : ""));
            }
            catch (Exception ex) { return ((Bitmap?)null, Converter.Friendly(ex), 0L, ""); }
            finally { _gate.Release(); }
        }).ContinueWith(t =>
        {
            if (_owner.IsDisposed || !_owner.IsHandleCreated) return;
            _owner.BeginInvoke(() =>
            {
                var (bmp, err, bytes, fmt) = t.Result;
                if (item.Removed || rotation != item.Rotation) { bmp?.Dispose(); return; } // superseded
                item.Thumb?.Dispose();
                item.Thumb = bmp;
                item.ThumbRotation = rotation;
                item.Error = err;
                item.Info = err ?? $"{fmt} · {Size(bytes)}";
                _changed();
            });
        });
    }

    private static string FormatName(SniffedFormat f) => f switch
    {
        SniffedFormat.Heif => "HEIC",
        SniffedFormat.Unknown => "file",
        _ => f.ToString().ToUpperInvariant(),
    };

    private static string Size(long b) => b > 1 << 20 ? $"{b / 1048576.0:0.0} MB" : $"{Math.Max(1, b / 1024)} KB";
}

/// <summary>Thumbnails and previews for files that are not pictures.</summary>
internal static class DocThumbs
{
    /// <summary>The first page of a PDF, or a paper sheet with a coloured label for other documents.</summary>
    public static (Bitmap Bitmap, string Kind) Make(string path, int px)
    {
        string ext = Path.GetExtension(path).ToLowerInvariant();
        if (IsPdf(path))
        {
            try
            {
                var doc = WindowsPdfRenderer.Load(path);
                var page = WindowsPdfRenderer.RenderPage(doc, 0, px);
                using var ms = new MemoryStream(page.Picture);
                return (new Bitmap(ms), $"PDF · {doc.PageCount} page{(doc.PageCount == 1 ? "" : "s")}");
            }
            catch { return (Card("PDF", px), "PDF"); }
        }
        var (label, kind) = Describe(ext);
        return (Card(label, px), kind);
    }

    public static bool IsPdf(string path)
    {
        try
        {
            using var fs = File.OpenRead(path);
            var head = new byte[1024];
            int n = fs.Read(head);
            int at = System.Text.Encoding.ASCII.GetString(head, 0, n).IndexOf("%PDF-", StringComparison.Ordinal);
            return at == 0 || (at > 0 && Path.GetExtension(path).Equals(".pdf", StringComparison.OrdinalIgnoreCase));
        }
        catch { return false; }
    }

    public static (string Label, string Kind) Describe(string ext) => ext switch
    {
        ".doc" or ".docx" or ".docm" or ".dot" or ".dotx" or ".odt" or ".rtf" or ".wpd" or ".wps" or ".pages" => (ext.TrimStart('.').ToUpperInvariant(), "Document"),
        ".xls" or ".xlsx" or ".xlsm" or ".xlsb" or ".ods" or ".numbers" => (ext.TrimStart('.').ToUpperInvariant(), "Spreadsheet"),
        ".csv" or ".tsv" => (ext.TrimStart('.').ToUpperInvariant(), "Table"),
        ".ppt" or ".pptx" or ".pptm" or ".pps" or ".ppsx" or ".odp" or ".key" => (ext.TrimStart('.').ToUpperInvariant(), "Slides"),
        ".eml" or ".msg" => ("MAIL", "E-mail"),
        ".html" or ".htm" or ".xhtml" or ".mht" or ".mhtml" => ("WEB", "Web page"),
        ".md" or ".markdown" => ("MD", "Markdown"),
        ".svg" => ("SVG", "Drawing"),
        "" => ("FILE", "File"),
        _ => (ext.TrimStart('.').ToUpperInvariant(), "Text"),
    };

    private static Color LabelColour(string label) => label switch
    {
        "DOC" or "DOCX" or "DOCM" or "DOT" or "DOTX" or "ODT" or "RTF" => Color.FromArgb(43, 87, 154),
        "XLS" or "XLSX" or "XLSM" or "XLSB" or "ODS" or "CSV" or "TSV" => Color.FromArgb(33, 115, 70),
        "PPT" or "PPTX" or "PPTM" or "PPS" or "PPSX" or "ODP" => Color.FromArgb(196, 62, 28),
        "MAIL" => Color.FromArgb(0, 114, 198),
        "PDF" => Color.FromArgb(200, 30, 30),
        _ => Color.FromArgb(90, 86, 78),
    };

    /// <summary>A sheet of paper with ruled lines and the file type on a coloured tab.</summary>
    public static Bitmap Card(string label, int px)
    {
        int h = Math.Max(48, px), w = (int)(h * 0.76);
        var bmp = new Bitmap(w, h);
        using var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        g.Clear(Color.Transparent);
        float fold = w * 0.24f;
        using (var path = new GraphicsPath())
        {
            path.AddPolygon(new[] { new PointF(1, 1), new PointF(w - fold, 1), new PointF(w - 1, fold), new PointF(w - 1, h - 1), new PointF(1, h - 1) });
            g.FillPath(Brushes.White, path);
            using var edge = new Pen(Color.FromArgb(170, 160, 140), Math.Max(1, h / 90f));
            g.DrawPath(edge, path);
        }
        using (var foldBrush = new SolidBrush(Color.FromArgb(225, 218, 200)))
            g.FillPolygon(foldBrush, new[] { new PointF(w - fold, 1), new PointF(w - fold, fold), new PointF(w - 1, fold) });
        using (var line = new Pen(Color.FromArgb(215, 210, 198), Math.Max(1, h / 70f)))
            for (float y = h * 0.30f; y < h * 0.9f; y += h * 0.08f) g.DrawLine(line, w * 0.14f, y, w * (y < h * 0.4f ? 0.6f : 0.86f), y);
        var tab = new RectangleF(w * 0.08f, h * 0.56f, w * 0.84f, h * 0.24f);
        using (var b = new SolidBrush(LabelColour(label))) g.FillRectangle(b, tab);
        using var font = new Font(Theme.Display, Math.Max(5, tab.Height * 0.42f), FontStyle.Regular, GraphicsUnit.Pixel);
        using var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        g.DrawString(label.Length > 5 ? label[..5] : label, font, Brushes.White, tab, fmt);
        return bmp;
    }
}
