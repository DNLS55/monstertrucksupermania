using System.Text;
using Pandrew.Core.Pdf;
using UglyToad.PdfPig.Writer;
using PigDocument = UglyToad.PdfPig.PdfDocument;

namespace Pandrew.Core.Documents;

/// <summary>What a finished document is about: the words read from it, for naming it.</summary>
public sealed class DocumentInfo
{
    public string Text { get; internal set; } = "";
    /// <summary>The largest line on the first page (a heading or letterhead), if there is one.</summary>
    public string? Title { get; internal set; }
    public string SourceName { get; internal set; } = "";
    public DateTime SourceDate { get; internal set; }
    public int Pages { get; internal set; }
    public int OcrPages { get; internal set; }
    /// <summary>For e-mails: the subject and the sender.</summary>
    public string? MailSubject { get; internal set; }
    public string? MailFrom { get; internal set; }
    public DateTimeOffset? MailDate { get; internal set; }
}

public sealed record WrittenDocument(string Path, DocumentInfo Info);

public sealed class AllToPdfResult
{
    public List<WrittenDocument> Written { get; } = new();
    public List<(string File, string Error)> Failed { get; } = new();
    public List<string> Notes { get; } = new();
    public bool Cancelled { get; set; }
}

public sealed class AllToPdfOptions
{
    public OutputMode Mode { get; init; } = OutputMode.OnePdf;
    public PageSize PageSize { get; init; } = PageSize.A4;
    public PdfQuality Quality { get; init; } = PdfQuality.Small;
    public double MarginPt { get; init; } = 28;
    /// <summary>Read the text in pictures and scanned pages so the PDF can be searched and copied from.</summary>
    public bool Ocr { get; init; } = true;
    /// <summary>For <see cref="OutputMode.OnePdf"/>: the PDF file. For one PDF per file: the folder.</summary>
    public required string Output { get; init; }
}

/// <summary>Turns any mix of pictures, PDFs, office documents, web pages, text and e-mails into small, searchable PDFs.</summary>
public static class AllToPdf
{
    public static readonly string[] OtherExtensions =
    {
        ".pdf", ".eml", ".msg",
        ".doc", ".docx", ".docm", ".dot", ".dotx", ".odt", ".rtf", ".wpd", ".wps", ".pages",
        ".xls", ".xlsx", ".xlsm", ".xlsb", ".ods", ".csv", ".tsv", ".numbers",
        ".ppt", ".pptx", ".pptm", ".pps", ".ppsx", ".odp", ".key",
        ".odg", ".vsd", ".vsdx", ".pub", ".svg", ".html", ".htm", ".xhtml", ".mht", ".mhtml",
        ".txt", ".text", ".md", ".markdown", ".log", ".json", ".xml", ".yaml", ".yml", ".ini", ".sql",
    };

    public static bool LooksSupported(string path) =>
        Imaging.LooksSupported(path) || OtherExtensions.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase);

    public static AllToPdfResult Run(IReadOnlyList<PhotoJob> jobs, AllToPdfOptions o, DocumentToolkit kit,
        IProgress<ConvertProgress>? progress = null, CancellationToken ct = default)
    {
        var result = new AllToPdfResult();
        if (jobs.Count == 0) return result;
        if (o.Ocr && kit.Ocr is null) result.Notes.Add("Text recognition is not available on this computer, so pictures were not made searchable.");

        if (o.Mode == OutputMode.OnePdf)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(o.Output))!);
            using var asm = new Assembly(o, kit, Path.GetFileNameWithoutExtension(o.Output));
            for (int i = 0; i < jobs.Count; i++)
            {
                progress?.Report(new ConvertProgress(i, jobs.Count, Path.GetFileName(jobs[i].Path)));
                ct.ThrowIfCancellationRequested();
                if (i == 0) asm.Info.SourceName = Path.GetFileNameWithoutExtension(jobs[i].Path);
                var before = asm.Mark();
                try { asm.Add(jobs[i], depth: 0, ct, msg => progress?.Report(new ConvertProgress(i, jobs.Count, msg))); }
                catch (Exception ex) when (ex is not OperationCanceledException && !asm.Broken)
                {
                    // Leave out every page of a file that failed half-way, not just the rest of it.
                    asm.Rollback(before);
                    result.Failed.Add((jobs[i].Path, Friendly(ex)));
                }
            }
            ct.ThrowIfCancellationRequested();
            if (asm.PageCount > 0) result.Written.Add(new WrittenDocument(asm.Finish(o.Output), asm.Info));
            result.Notes.AddRange(asm.Notes);
        }
        else
        {
            Directory.CreateDirectory(o.Output);
            var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < jobs.Count; i++)
            {
                progress?.Report(new ConvertProgress(i, jobs.Count, Path.GetFileName(jobs[i].Path)));
                if (ct.IsCancellationRequested) { result.Cancelled = true; return result; }
                string stem = Converter.SafeName(Path.GetFileNameWithoutExtension(jobs[i].Path));
                string target = Converter.UniquePath(o.Output, stem, ".pdf", used);
                try
                {
                    using var asm = new Assembly(o, kit, stem);
                    asm.Info.SourceName = stem;
                    asm.Add(jobs[i], depth: 0, ct, msg => progress?.Report(new ConvertProgress(i, jobs.Count, msg)));
                    if (asm.PageCount == 0) throw new InvalidOperationException("Nothing in this file could be put on a page.");
                    result.Written.Add(new WrittenDocument(asm.Finish(target), asm.Info));
                    result.Notes.AddRange(asm.Notes);
                }
                catch (OperationCanceledException) { result.Cancelled = true; return result; }
                catch (Exception ex) { result.Failed.Add((jobs[i].Path, Friendly(ex))); }
            }
        }
        progress?.Report(new ConvertProgress(jobs.Count, jobs.Count, ""));
        return result;
    }

    public static string Friendly(Exception ex) => ex switch
    {
        UglyToad.PdfPig.Core.PdfDocumentFormatException => "This PDF is damaged, so its pages could not be copied.",
        _ => Converter.Friendly(ex),
    };

    /// <summary>Builds one output PDF from any number of sources.</summary>
    private sealed class Assembly : IDisposable
    {
        private readonly AllToPdfOptions _o;
        private readonly DocumentToolkit _kit;
        private readonly string _temp;
        private readonly string _imagesPath;
        private readonly FileStream _imagesStream;
        private readonly PdfWriter _images;
        private readonly List<(string? Pdf, int Index)> _pages = new(); // Pdf null → page n of our own picture PDF
        private readonly StringBuilder _text = new();
        private int _scratch;

        public DocumentInfo Info { get; } = new();
        public List<string> Notes { get; } = new();
        public int PageCount => _pages.Count;
        /// <summary>Set when writing itself failed (disk full): the whole job must stop, not just this file.</summary>
        public bool Broken { get; private set; }

        public Assembly(AllToPdfOptions o, DocumentToolkit kit, string title)
        {
            _o = o; _kit = kit;
            _temp = Path.Combine(Path.GetTempPath(), "pandrew-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(_temp);
            _imagesPath = Path.Combine(_temp, "pictures.pdf");
            _imagesStream = new FileStream(_imagesPath, FileMode.Create, FileAccess.ReadWrite, FileShare.Read, 1 << 16);
            _images = new PdfWriter(_imagesStream, title);
        }

        private string Scratch(string ext) => Path.Combine(_temp, $"s{++_scratch}{ext}");

        public void Add(PhotoJob job, int depth, CancellationToken ct, Action<string> status)
        {
            string path = job.Path;
            string ext = Path.GetExtension(path).ToLowerInvariant();
            string name = Path.GetFileName(path);
            if (Info.SourceDate == default) Info.SourceDate = File.GetLastWriteTime(path);
            var sniffed = Imaging.SniffFile(path);

            if (sniffed != SniffedFormat.Unknown)
            {
                int frames = Imaging.CountPages(path);
                for (int f = 0; f < frames; f++)
                {
                    ct.ThrowIfCancellationRequested();
                    status(frames > 1 ? $"{name} – page {f + 1} of {frames}" : name);
                    var page = Imaging.PrepareDocument(path, f, job.Rotation, _o.Quality, _o.Ocr && _kit.Ocr is not null);
                    AddPicture(page, null, status, name);
                }
                return;
            }
            if (IsPdf(path, ext)) { AddPdf(path, ct, status, name); return; }
            if (MailToHtml.Handles(ext))
            {
                status(name + " – reading the e-mail");
                var mail = MailToHtml.Convert(path, Path.Combine(_temp, $"mail{++_scratch}"));
                if (depth == 0) { Info.MailSubject ??= mail.Subject; Info.MailFrom ??= mail.From; Info.MailDate ??= mail.Date; }
                string html = Scratch(".html");
                File.WriteAllText(html, mail.Html, new UTF8Encoding(false));
                AddViaConverters(html, ct, status, name);
                if (depth < 2)
                {
                    foreach (var att in mail.Attachments)
                    {
                        if (!LooksSupported(att)) { Notes.Add($"{name}: the attachment “{Path.GetFileName(att)}” is not a kind of file Pandrew can put in a PDF."); continue; }
                        var mark = Mark();
                        try { Add(new PhotoJob(att), depth + 1, ct, status); }
                        catch (Exception ex) when (ex is not OperationCanceledException && !Broken)
                        {
                            Rollback(mark);
                            Notes.Add($"{name}: the attachment “{Path.GetFileName(att)}” was left out ({Friendly(ex)})");
                        }
                    }
                }
                return;
            }
            if (TextToHtml.Handles(ext) && !(ext is ".csv" && _kit.Converters.Any(c => c.IsAvailable && c.Name.Contains("Excel"))))
            {
                string html = Scratch(".html");
                File.WriteAllText(html, TextToHtml.Convert(path), new UTF8Encoding(false));
                AddViaConverters(html, ct, status, name);
                return;
            }
            AddViaConverters(path, ct, status, name);
        }

        /// <summary>
        /// A .pdf may have a little junk before its header (the format allows up to 1 KB); any other file must start
        /// with it – a text file or e-mail that merely mentions “%PDF-1.4” is not a PDF.
        /// </summary>
        internal static bool IsPdf(string path, string ext)
        {
            using var fs = File.OpenRead(path);
            var head = new byte[1024];
            int n = fs.Read(head);
            int at = Encoding.ASCII.GetString(head, 0, n).IndexOf("%PDF-", StringComparison.Ordinal);
            return at == 0 || (at > 0 && ext == ".pdf");
        }

        private void AddViaConverters(string path, CancellationToken ct, Action<string> status, string shownName)
        {
            string ext = Path.GetExtension(path);
            var errors = new List<string>();
            foreach (var c in _kit.Converters)
            {
                if (!c.IsAvailable || !c.CanConvert(ext)) continue;
                ct.ThrowIfCancellationRequested();
                status($"{shownName} – converting with {c.Name}");
                string pdf = Scratch(".pdf");
                try
                {
                    c.Convert(path, pdf, ct);
                    _kit.Log?.Invoke($"{shownName}: converted with {c.Name}");
                    AddPdf(pdf, ct, status, shownName);
                    return;
                }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex)
                {
                    _kit.Log?.Invoke($"{shownName}: {c.Name} failed: {ex.Message}");
                    errors.Add($"{c.Name}: {ex.Message}");
                }
            }
            if (errors.Count > 0) throw new InvalidOperationException(string.Join(" ", errors));
            throw new InvalidOperationException(ext.ToLowerInvariant() switch
            {
                ".doc" or ".docx" or ".rtf" or ".odt" or ".xls" or ".xlsx" or ".ppt" or ".pptx" or ".odp" or ".ods" =>
                    "To convert office documents, Pandrew needs Microsoft Office or the free LibreOffice (libreoffice.org).",
                _ => $"Pandrew cannot open {ext} files on this computer.",
            });
        }

        private void AddPdf(string path, CancellationToken ct, Action<string> status, string shownName)
        {
            var info = PdfInspector.Inspect(path);
            if (info.Pages.Count == 0) throw new InvalidOperationException("This PDF has no pages.");
            if (Info.Title is null && _pages.Count == 0) Info.Title = info.Title;
            bool canOcr = _o.Ocr && _kit.Ocr is not null && _kit.Rasterizer is not null;
            foreach (var p in info.Pages)
            {
                ct.ThrowIfCancellationRequested();
                status(info.Pages.Count > 1 ? $"{shownName} – page {p.Index + 1} of {info.Pages.Count}" : shownName);
                if (!p.HasText && p.HasImages && canOcr)
                {
                    // A scanned page: read its text, and store it compactly.
                    int longSide = _o.Quality == PdfQuality.Best ? 4000 : 3000;
                    var r = _kit.Rasterizer!.Render(path, p.Index, longSide);
                    var page = Imaging.PrepareDocument(r.Picture, _o.Quality, forOcr: true);
                    AddPicture(page, (r.WidthPt, r.HeightPt), status, shownName);
                }
                else
                {
                    _pages.Add((path, p.Index));
                    Append(p.Text);
                }
            }
            Info.Pages = _pages.Count;
        }

        private void AddPicture(DocumentImage page, (double, double)? exactSize, Action<string> status, string shownName)
        {
            OcrPage? text = null;
            if (page.OcrPng is not null && _kit.Ocr is not null)
            {
                status(shownName + " – reading the text");
                try { text = _kit.Ocr.Recognize(page.OcrPng, page.OcrWidth, page.OcrHeight); }
                catch (Exception ex) { _kit.Log?.Invoke($"{shownName}: OCR failed: {ex.Message}"); }
                if (text is { Lines.Count: > 0 })
                {
                    Info.OcrPages++;
                    Append(text.Text);
                    if (Info.Title is null && _pages.Count == 0) Info.Title = BiggestLine(text);
                }
            }
            try { _images.AddJpegPage(page.Embed, _o.PageSize, _o.MarginPt, text, exactSize); }
            catch { Broken = true; throw; }
            _pages.Add((null, _images.PageCount - 1));
            Info.Pages = _pages.Count;
        }

        private static string? BiggestLine(OcrPage page)
        {
            var best = page.Lines.Where(l => l.Words.Count > 0 && l.Text.Any(char.IsLetter))
                .Select(l => (Line: l, H: l.Words.Average(w => w.H)))
                .OrderByDescending(x => x.H).FirstOrDefault();
            if (best.Line is null) return null;
            string s = best.Line.Text.Trim();
            return s.Length > 90 ? s[..90] : s;
        }

        private void Append(string text)
        {
            if (_text.Length > 40_000 || string.IsNullOrWhiteSpace(text)) return;
            _text.Append(text.Trim()).Append("\n\n");
            Info.Text = _text.ToString();
        }

        /// <summary>Where the document stands now, so a file that fails half-way can be taken out again completely.</summary>
        public readonly record struct Checkpoint(int Pages, int TextLength, string? Title, int OcrPages, string? Subject, string? From, DateTimeOffset? Date);

        public Checkpoint Mark() => new(_pages.Count, _text.Length, Info.Title, Info.OcrPages, Info.MailSubject, Info.MailFrom, Info.MailDate);

        public void Rollback(Checkpoint c)
        {
            if (_pages.Count > c.Pages) _pages.RemoveRange(c.Pages, _pages.Count - c.Pages);
            if (_text.Length > c.TextLength) _text.Length = c.TextLength;
            Info.Text = _text.ToString();
            Info.Title = c.Title;
            Info.OcrPages = c.OcrPages;
            Info.MailSubject = c.Subject;
            Info.MailFrom = c.From;
            Info.MailDate = c.Date;
            Info.Pages = _pages.Count;
        }

        public string Finish(string target)
        {
            string tmp = target + ".part";
            try
            {
                // Only pictures, none rolled back: our own PDF is already the answer.
                bool ownPdfIsComplete = _pages.Count == _images.PageCount && _pages.All(p => p.Pdf is null);
                if (ownPdfIsComplete)
                {
                    _images.Finish();
                    _imagesStream.Close();
                    File.Copy(_imagesPath, tmp, overwrite: true);
                }
                else
                {
                    if (_images.PageCount > 0) _images.Finish();
                    _imagesStream.Close();
                    var opened = new Dictionary<string, PigDocument>();
                    try
                    {
                        using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write))
                        using (var output = new PdfDocumentBuilder(fs))
                        {
                            output.DocumentInformation.Title = Path.GetFileNameWithoutExtension(target);
                            output.DocumentInformation.Creator = "Pandrew";
                            output.DocumentInformation.Producer = "Pandrew";
                            foreach (var (pdf, index) in _pages)
                            {
                                string src = pdf ?? _imagesPath;
                                if (!opened.TryGetValue(src, out var doc))
                                    opened[src] = doc = PigDocument.Open(src, new UglyToad.PdfPig.ParsingOptions { UseLenientParsing = true, SkipMissingFonts = true });
                                output.AddPage(doc, index + 1);
                            }
                        }
                    }
                    finally
                    {
                        foreach (var d in opened.Values) d.Dispose();
                    }
                }
                return MoveIntoPlace(tmp, target);
            }
            catch
            {
                try { File.Delete(tmp); } catch { }
                throw;
            }
        }

        private static string MoveIntoPlace(string tmp, string target)
        {
            try { File.Move(tmp, target, overwrite: true); return target; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                string alt = Converter.UniquePath(Path.GetDirectoryName(target)!, Path.GetFileNameWithoutExtension(target), ".pdf", new());
                File.Move(tmp, alt);
                return alt;
            }
        }

        public void Dispose()
        {
            try { _imagesStream.Dispose(); } catch { }
            try { Directory.Delete(_temp, recursive: true); } catch { }
        }
    }
}
