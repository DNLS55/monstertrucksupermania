using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Pandrew.Core.Documents;
using Pandrew.Core.Naming;
using Pandrew.Core.Pdf;

namespace Pandrew.Core.Tests;

/// <summary>Reads text from PNGs with Tesseract when it is installed (Linux test runs); Windows uses Windows OCR.</summary>
internal sealed class TesseractOcr : ITextRecognizer
{
    public static readonly string? Exe = ProcessRunner.Find("tesseract");
    public string Name => "Tesseract";
    public OcrPage? Recognize(byte[] png, int width, int height)
    {
        string f = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N") + ".png");
        File.WriteAllBytes(f, png);
        try
        {
            var r = ProcessRunner.Run(Exe!, new[] { f, "stdout", "tsv" });
            var lines = new SortedDictionary<string, List<OcrWord>>();
            foreach (var row in r.Stdout.Split('\n').Skip(1))
            {
                var c = row.Split('\t');
                if (c.Length < 12 || c[0] != "5" || c[11].Trim().Length == 0) continue;
                string key = $"{int.Parse(c[2]):D4}{int.Parse(c[3]):D4}{int.Parse(c[4]):D4}";
                double l = int.Parse(c[6]), t = int.Parse(c[7]), w = int.Parse(c[8]), h = int.Parse(c[9]);
                (lines.TryGetValue(key, out var list) ? list : lines[key] = new()).Add(new OcrWord(c[11].Trim(), l / width, t / height, w / width, h / height));
            }
            return new OcrPage(lines.Values.Select(ws => new OcrLine(ws)).ToList());
        }
        finally { File.Delete(f); }
    }
}

/// <summary>Always "reads" the same words, at known places, so positions can be checked exactly.</summary>
internal sealed class FixedOcr : ITextRecognizer
{
    public string Name => "Fixed";
    public int Calls;
    public OcrPage? Recognize(byte[] png, int width, int height)
    {
        Calls++;
        return new OcrPage(new[]
        {
            new OcrLine(new[] { new OcrWord("INVOICE", 0.10, 0.10, 0.30, 0.05) }),
            new OcrLine(new[] { new OcrWord("Grüße", 0.10, 0.50, 0.20, 0.02), new OcrWord("€12.50", 0.35, 0.50, 0.15, 0.02) }),
        });
    }
}

/// <summary>Draws PDF pages with poppler's pdftoppm (tests only; the app uses Windows' own PDF renderer).</summary>
internal sealed class PopplerRasterizer : IPdfRasterizer
{
    public static readonly string? Exe = ProcessRunner.Find("pdftoppm");
    public RenderedPage Render(string pdf, int index, int longSidePx)
    {
        string stem = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
        ProcessRunner.Run(Exe!, new[] { "-png", "-singlefile", "-scale-to", longSidePx.ToString(), "-f", (index + 1).ToString(), "-l", (index + 1).ToString(), pdf, stem });
        var bytes = File.ReadAllBytes(stem + ".png");
        File.Delete(stem + ".png");
        using var doc = UglyToad.PdfPig.PdfDocument.Open(pdf);
        var p = doc.GetPage(index + 1);
        return new RenderedPage(bytes, p.Width, p.Height);
    }
}

public class DocumentTests
{
    private static string D(string name) => Path.Combine(ImagingAndPdfTests.Fixtures, "docs", name);
    private static string Tmp() { var d = Path.Combine(Path.GetTempPath(), "pandrew-test-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(d); return d; }

    private static string PdfToText(string pdf, params string[] extra)
    {
        var exe = ProcessRunner.Find("pdftotext") ?? throw new SkipException("pdftotext");
        // Through a file, in UTF-8: some Windows builds of pdftotext write nothing to stdout for -bbox.
        string txt = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N") + ".txt");
        ProcessRunner.Run(exe, new[] { "-enc", "UTF-8" }.Concat(extra).Concat(new[] { pdf, txt }));
        if (!File.Exists(txt)) return ""; // an option this build does not have (xpdf's pdftotext has no -bbox)
        try { return File.ReadAllText(txt, Encoding.UTF8); } finally { File.Delete(txt); }
    }

    private static int Pages(string pdf) => UglyToad.PdfPig.PdfDocument.Open(pdf).NumberOfPages;

    private static AllToPdfResult Run(string output, DocumentToolkit kit, OutputMode mode, params string[] files) =>
        AllToPdf.Run(files.Select(f => new PhotoJob(f)).ToList(), new AllToPdfOptions { Output = output, Mode = mode, Quality = PdfQuality.Small }, kit);

    private static DocumentToolkit Kit(ITextRecognizer? ocr = null) => new()
    {
        Ocr = ocr,
        Rasterizer = PopplerRasterizer.Exe is null ? null : new PopplerRasterizer(),
        Converters = new IDocumentConverter[] { new LibreOfficeConverter() },
    };

    [Fact]
    public void Ocr_words_become_invisible_searchable_text_in_the_right_place()
    {
        string dir = Tmp(), output = Path.Combine(dir, "out.pdf");
        var r = AllToPdf.Run(new[] { new PhotoJob(D("stamped.png")) },
            new AllToPdfOptions { Output = output, PageSize = PageSize.FitPhoto, Quality = PdfQuality.Small }, new DocumentToolkit { Ocr = new FixedOcr() });
        Assert.Empty(r.Failed);
        string text = PdfToText(output);
        Assert.Contains("INVOICE", text);
        Assert.Contains("Grüße", text); // text beyond Latin-1 survives: the font maps every code to Unicode
        Assert.Contains("€12.50", text);
        // Positions: FitPhoto page is 595.3 × 841.9 pt for a 1240 × 1754 picture; INVOICE spans x 10%–40%, y 10%–15%.
        // Checked with PdfPig everywhere: the word starts and ends where the picture shows it, on the right line.
        using (var doc = UglyToad.PdfPig.PdfDocument.Open(output))
        {
            var letters = doc.GetPage(1).Letters;
            int at = string.Concat(letters.Select(l => l.Value)).IndexOf("INVOICE", StringComparison.Ordinal);
            Assert.True(at >= 0);
            double startX = letters[at].StartBaseLine.X, endX = letters[at + 6].EndBaseLine.X, baseY = letters[at].StartBaseLine.Y;
            Assert.InRange(startX, 0.10 * 595.3 - 3, 0.10 * 595.3 + 3);
            Assert.InRange(endX, 0.40 * 595.3 - 6, 0.40 * 595.3 + 6);
            Assert.InRange(baseY, (1 - 0.15) * 841.9 - 2, (1 - 0.10) * 841.9); // PDF y runs upwards
        }
        // And with poppler's word boxes where that pdftotext is installed (Linux).
        string bbox = PdfToText(output, "-bbox");
        if (bbox.Contains("<word"))
        {
            var m = Regex.Match(bbox, @"xMin=""([\d.]+)"" yMin=""([\d.]+)"" xMax=""([\d.]+)"" yMax=""([\d.]+)"">INVOICE<");
            Assert.True(m.Success, bbox);
            double v(int i) => double.Parse(m.Groups[i].Value, CultureInfo.InvariantCulture);
            Assert.InRange(v(1), 0.10 * 595.3 - 3, 0.10 * 595.3 + 3);
            Assert.InRange(v(3), 0.40 * 595.3 - 6, 0.40 * 595.3 + 6);
            Assert.InRange(v(2), 0.10 * 841.9 - 8, 0.15 * 841.9);
            Assert.InRange(v(4), 0.10 * 841.9, 0.15 * 841.9 + 8);
        }
        Assert.Equal(1, r.Written[0].Info.OcrPages);
        Assert.Contains("INVOICE", r.Written[0].Info.Text);
        PdfCheck.AssertValid(File.ReadAllBytes(output), 1);
    }

    [Fact]
    public void Pages_without_colour_are_stored_grey_and_a_red_stamp_keeps_its_colour()
    {
        using var warm = Imaging.Load(D("letter_photo.jpg"));
        Assert.True(Imaging.LooksGrey(warm));
        using var stamped = Imaging.Load(D("stamped.png"));
        Assert.False(Imaging.LooksGrey(stamped));
        var page = Imaging.PrepareDocument(D("letter_photo.jpg"), 0, 0, PdfQuality.Small, forOcr: true);
        Assert.True(page.Grey);
        Assert.Equal(1, PdfWriter.JpegComponents(page.Embed.Jpeg));
        Assert.NotNull(page.OcrPng);
    }

    [Fact]
    public void Every_page_of_a_multi_page_tiff_is_kept()
    {
        Assert.Equal(3, Imaging.CountPages(D("scan_three_pages.tiff")));
        string dir = Tmp(), output = Path.Combine(dir, "out.pdf");
        var r = Run(output, new DocumentToolkit(), OutputMode.OnePdf, D("scan_three_pages.tiff"));
        Assert.Empty(r.Failed);
        Assert.Equal(3, Pages(output));
    }

    [Fact]
    public void A_scanned_pdf_gets_a_text_layer_and_keeps_its_page_size()
    {
        if (PopplerRasterizer.Exe is null) return;
        string dir = Tmp(), output = Path.Combine(dir, "out.pdf");
        var ocr = new FixedOcr();
        var r = Run(output, Kit(ocr), OutputMode.OnePdf, D("scanned_no_text.pdf"));
        Assert.Empty(r.Failed);
        Assert.Equal(2, ocr.Calls);
        Assert.Equal(2, Pages(output));
        Assert.Contains("INVOICE", PdfToText(output));
        using var doc = UglyToad.PdfPig.PdfDocument.Open(output);
        var p = doc.GetPage(1);
        Assert.InRange(p.Width, 594, 597);   // 1240 px at 150 dpi = 595.2 pt
        Assert.InRange(p.Height, 841, 843);
    }

    [Fact]
    public void A_pdf_with_real_text_is_copied_as_it_is_and_merged_with_pictures()
    {
        string dir = Tmp(), output = Path.Combine(dir, "out.pdf");
        var ocr = new FixedOcr();
        var r = Run(output, Kit(ocr), OutputMode.OnePdf, D("born_digital.pdf"), D("stamped.png"), D("scan_three_pages.tiff"));
        Assert.Empty(r.Failed);
        Assert.Equal(2 + 1 + 3, Pages(output));
        Assert.Equal(4, ocr.Calls); // the born-digital pages are not OCR'd
        string text = PdfToText(output);
        Assert.Contains("Employment Contract", text);
        Assert.Contains("INVOICE", text);
        var info = r.Written[0].Info;
        Assert.Equal("Employment Contract", info.Title);
        Assert.Contains("hereby agree", info.Text);
    }

    [Fact]
    public void A_file_that_fails_leaves_no_pages_behind_and_the_rest_still_converts()
    {
        string dir = Tmp(), output = Path.Combine(dir, "out.pdf");
        var r = Run(output, new DocumentToolkit(), OutputMode.OnePdf, D("stamped.png"), D("mystery.xyz"), D("letter_photo.jpg"));
        Assert.Single(r.Failed);
        Assert.Contains("mystery.xyz", r.Failed[0].File);
        Assert.Equal(2, Pages(output));
    }

    [Fact]
    public void Office_text_markdown_csv_and_web_pages_convert_with_libreoffice()
    {
        if (!new LibreOfficeConverter().IsAvailable) return;
        string dir = Tmp();
        var files = new[] { "angebot.docx", "budget.xlsx", "notes.md", "readme.txt", "tracks.csv", "page.html" }.Select(D).ToArray();
        var r = Run(dir, Kit(), OutputMode.PdfPerPhoto, files);
        Assert.Empty(r.Failed);
        Assert.Equal(files.Length, r.Written.Count);
        var byName = r.Written.ToDictionary(w => Path.GetFileNameWithoutExtension(w.Path));
        Assert.Contains("Bluebird Studios GmbH", PdfToText(byName["angebot"].Path));
        Assert.Contains("Ride cymbal", PdfToText(byName["budget"].Path));
        string md = PdfToText(byName["notes"].Path);
        Assert.Contains("Session notes", md);
        Assert.Contains("brushes", md);
        Assert.DoesNotContain("**", md);
        Assert.Contains("Café receipts – kept", PdfToText(byName["readme"].Path)); // a Windows-1252 file is read correctly
        Assert.Contains("Andrew's Mood", PdfToText(byName["tracks"].Path));
        Assert.Contains("Friday Night Hard Bop", PdfToText(byName["page"].Path));
        Assert.Contains("Session notes", byName["notes"].Info.Text);
    }

    [Fact]
    public void An_email_becomes_its_message_then_its_attachments_without_web_trackers()
    {
        string dir = Tmp();
        var mail = MailToHtml.Convert(D("order.eml"), Path.Combine(dir, "att"));
        Assert.Equal("Your order 5512 has shipped", mail.Subject);
        Assert.Equal("Blue Lamp Records", mail.From);
        Assert.DoesNotContain("tracker.example.com", mail.Html);
        Assert.DoesNotContain("<script", mail.Html);
        Assert.Contains("data:image/png;base64,", mail.Html); // the inline logo is kept
        Assert.Equal(new[] { "receipt.png", "setup.exe" }, mail.Attachments.Select(Path.GetFileName));

        if (!new LibreOfficeConverter().IsAvailable) return;
        string output = Path.Combine(dir, "mail.pdf");
        var r = Run(output, Kit(new FixedOcr()), OutputMode.OnePdf, D("order.eml"));
        Assert.Empty(r.Failed);
        Assert.True(Pages(output) >= 2);
        string text = PdfToText(output);
        Assert.Contains("Your order 5512 has shipped", text);
        Assert.Contains(r.Notes, n => n.Contains("setup.exe"));
        var name = DocumentNamer.Suggest(r.Written[0].Info);
        Assert.Equal("2024-05-14 E-mail – Blue Lamp Records – Your order 5512 has shipped", name.Name);
    }

    [Theory]
    [InlineData("<style>@import url(https://t.example/a.css); p{color:red}</style>")]
    [InlineData("<img src=https://t.example/p.gif>")]
    [InlineData("<img srcset=\"https://t.example/p.gif 1x\">")]
    [InlineData("<svg><image href=\"https://t.example/p.gif\"/></svg>")]
    [InlineData("<svg/onload=alert(1)>")]
    [InlineData("<img src=\"x\"/onerror=alert(1)>")]
    [InlineData("<scr<script></script>ipt>alert(1)</script>")]
    [InlineData("<div style=\"background:url( 'https://t.example/bg.png')\">x</div>")]
    [InlineData("<a href=\"javascript:alert(1)\">x</a>")]
    public void Mail_html_cannot_load_anything_or_run_script(string body)
    {
        string clean = MailToHtml.CleanHtml("<html><body>" + body + "</body></html>", _ => null);
        Assert.DoesNotContain("t.example", clean);
        foreach (var bad in new[] { "<script", "onload", "onerror", "javascript:", "@import" })
            Assert.DoesNotContain(bad, clean, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("Content-Security-Policy", MailToHtml.Convert(D("order.eml"), Path.Combine(Tmp(), "a")).Html);
    }

    [Fact]
    public void Ordinary_links_in_mails_are_kept()
    {
        string clean = MailToHtml.CleanHtml("<body><a href=\"https://shop.example/track\">Track</a></body>", _ => null);
        Assert.Contains("https://shop.example/track", clean);
    }

    [Fact]
    public void A_text_file_that_mentions_pdf_is_not_a_pdf()
    {
        string dir = Tmp(), txt = Path.Combine(dir, "note.txt");
        File.WriteAllText(txt, "This file talks about %PDF-1.4 headers.");
        var r = Run(Path.Combine(dir, "out.pdf"), Kit(), OutputMode.OnePdf, txt);
        if (!new LibreOfficeConverter().IsAvailable) return;
        Assert.Empty(r.Failed);
    }

    [Fact]
    public void A_failed_first_file_does_not_name_the_document()
    {
        string dir = Tmp(), bad = Path.Combine(dir, "broken.eml");
        File.WriteAllText(bad, "From: Spam Co <x@spam.example>\r\nSubject: Buy now\r\nContent-Type: text/html\r\n\r\n<p>hi</p>");
        // No converters at all: the e-mail fails after its subject has been read.
        var r = Run(Path.Combine(dir, "out.pdf"), new DocumentToolkit(), OutputMode.OnePdf, bad, D("stamped.png"));
        Assert.Single(r.Failed);
        Assert.Null(r.Written[0].Info.MailSubject);
        Assert.Equal(1, r.Written[0].Info.Pages);
    }

    [Fact]
    public void Markdown_and_csv_basics()
    {
        string html = TextToHtml.FromMarkdown("# Title\n\nSome **bold** and `co*de*`.\n\n1. one\n2. two\n");
        Assert.Contains("<h1>Title</h1>", html);
        Assert.Contains("<strong>bold</strong>", html);
        Assert.Contains("<code>co*de*</code>", html);
        Assert.Contains("<ol>", html);
        var rows = TextToHtml.ParseCsv("a,\"b,c\",\"say \"\"hi\"\"\"\r\n1,2,3\n", ',').ToList();
        Assert.Equal(new[] { "a", "b,c", "say \"hi\"" }, rows[0]);
        Assert.Equal(2, rows.Count);
    }

    [Fact]
    public void Real_ocr_end_to_end_when_tesseract_is_installed()
    {
        if (TesseractOcr.Exe is null) return;
        string dir = Tmp(), output = Path.Combine(dir, "out.pdf");
        var r = Run(output, Kit(new TesseractOcr()), OutputMode.OnePdf, D("letter_photo.jpg"));
        Assert.Empty(r.Failed);
        string text = PdfToText(output);
        Assert.Contains("Thames Water", text);
        Assert.Contains("TW-448812", text);
        var name = DocumentNamer.Suggest(r.Written[0].Info, new DateTime(2025, 1, 1));
        Assert.Equal("2024-03-12 Invoice – Thames Water Utilities Ltd", name.Name);
        Assert.True(new FileInfo(output).Length < 250_000, $"{new FileInfo(output).Length} bytes");
    }
}

public class SkipException(string what) : Exception($"{what} is not installed");

public class NamingTests
{
    private static DocumentInfo Info(string text, string? title = null) =>
        new DocumentInfoBuilder(text, title).Build();

    [Theory]
    [InlineData("Thames Water Utilities Ltd\nINVOICE\nInvoice date: 12 March 2024\nTotal due by 2 April 2024", "INVOICE", "2024-03-12 Invoice – Thames Water Utilities Ltd")]
    [InlineData("Stadtwerke München GmbH\nRechnung\nRechnungsdatum: 03.02.2025\nZahlbar bis 17.02.2025", null, "2025-02-03 Invoice – Stadtwerke München GmbH")]
    [InlineData("EDF Energie SA\nFacture\nDate de facture : 7 février 2024", null, "2024-02-07 Invoice – EDF Energie SA")]
    [InlineData("Barclays Bank UK PLC\nBank statement\nOpening balance £10.00 Closing balance £20.00\nStatement date 31/01/2024", null, "2024-01-31 Bank statement – Barclays Bank UK PLC")]
    [InlineData("Dear Andrew,\nThank you for your letter.\nYours sincerely\nJane", null, "Letter")]
    [InlineData("Payslip\nAcme Widgets Ltd\nPay date 2024-06-28\nNet pay 2,000.00", null, "2024-06-28 Payslip – Acme Widgets Ltd")]
    public void Offline_names(string text, string? title, string expected)
    {
        var s = DocumentNamer.Suggest(Info(text, title), new DateTime(2025, 6, 1));
        Assert.Equal(expected, s.Name);
    }

    [Theory]
    [InlineData("Session notes\nRecorded live on 2024-11-08.", "Session notes", "notes", "2024-11-08 Session notes")]
    [InlineData("Item Cost Piano tuning 90 Double bass strings 75", "Item Cost Piano tuning 90 Double bass strings 75", "budget", "budget")]
    [InlineData("Item Cost 90 75 240", "Item Cost 90 75 240", "IMG_2041", "2025-01-01 IMG_2041")]
    public void Without_a_known_kind_the_heading_or_a_meaningful_file_name_is_used(string text, string title, string source, string expected)
    {
        var info = new DocumentInfoBuilder(text, title) { Source = source }.Build();
        Assert.Equal(expected, DocumentNamer.Suggest(info, new DateTime(2025, 6, 1)).Name);
    }

    [Theory]
    [InlineData("IMG_1234", false)]
    [InlineData("20240301_101112", false)]
    [InlineData("Scan 3", false)]
    [InlineData("WhatsApp Image 2024-03-01 at 10.11.12", false)]
    [InlineData("budget", true)]
    [InlineData("Tax return notes", true)]
    public void Made_up_file_names_are_recognised(string stem, bool meaningful) =>
        Assert.Equal(meaningful, DocumentNamer.Meaningful(stem));

    [Fact]
    public void Yellowed_paper_turns_white()
    {
        using var img = Imaging.Load(Path.Combine(ImagingAndPdfTests.Fixtures, "docs", "letter_photo.jpg"));
        img.ColorType = ImageMagick.ColorType.Grayscale;
        Imaging.WhitenPaper(img);
        using var px = img.GetPixels();
        var paper = px.GetPixel(1000, 1600)!.ToColor()!;
        Assert.True(paper.R > 245, $"paper is {paper.R}");
    }

    [Fact]
    public void Dates_prefer_the_issue_date_over_due_dates_and_birthdays()
    {
        var today = new DateTime(2025, 6, 1);
        Assert.Equal(new DateTime(2024, 3, 12), DocumentNamer.FindDate("Due date: 01/04/2024\nInvoice date: 12/03/2024", today));
        Assert.Equal(new DateTime(2024, 12, 25), DocumentNamer.FindDate("December 25, 2024", today));
        Assert.Equal(new DateTime(2024, 3, 5), DocumentNamer.FindDate("5th of March 2024", today));
        Assert.Null(DocumentNamer.FindDate("Version 1.2.3, call 0800 123 456", today));
        Assert.Null(DocumentNamer.FindDate("2031-01-01", today)); // too far in the future to be the document's date
    }

    [Fact]
    public void Nothing_readable_keeps_the_old_name_with_the_date_in_front()
    {
        var info = new DocumentInfoBuilder("", null) { Source = "IMG_4411", Date = new DateTime(2024, 8, 1) }.Build();
        Assert.Equal("2024-08-01 IMG_4411", DocumentNamer.Suggest(info).Name);
    }

    [Theory]
    [InlineData("2024-03-12 Invoice – Thames Water\n", "2024-03-12 Invoice – Thames Water")]
    [InlineData("Filename: \"2024-03-12 Invoice - Thames Water.pdf\"", "2024-03-12 Invoice – Thames Water")]
    [InlineData("`2024-01-01 Receipt – Tesco`", "2024-01-01 Receipt – Tesco")]
    [InlineData("I'm sorry, I can't determine that.", null)]
    [InlineData("2024/01/01 a:b*c?", "2024_01_01 a_b_c_")]
    [InlineData("", null)]
    public void Ai_answers_are_cleaned_into_safe_names(string answer, string? expected) =>
        Assert.Equal(expected, AiNamer.Clean(answer));

    [Fact]
    public void Ai_helper_gets_the_text_on_stdin_and_no_api_keys()
    {
        if (OperatingSystem.IsWindows()) return; // the fake helper is a shell script
        string dir = Path.Combine(Path.GetTempPath(), "pandrew-fake-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        string log = Path.Combine(dir, "log.txt");
        string fake = Path.Combine(dir, "claude");
        File.WriteAllText(fake, $"#!/bin/sh\necho \"KEY=[$ANTHROPIC_API_KEY] ARGS=$*\" > '{log}'\ncat >> '{log}'\necho '2024-03-12 Invoice – Thames Water'\n");
        File.SetUnixFileMode(fake, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", "sk-should-not-be-passed");
        try
        {
            var namer = new AiNamer(AiHelper.Claude, fake);
            var info = Info("Thames Water Utilities Ltd\nINVOICE");
            var (name, problem) = namer.Suggest(info, DocumentNamer.Suggest(info));
            Assert.Null(problem);
            Assert.Equal("2024-03-12 Invoice – Thames Water", name);
            string seen = File.ReadAllText(log);
            Assert.Contains("KEY=[]", seen);
            Assert.Contains("--tools", seen);
            Assert.Contains("Thames Water Utilities Ltd", seen); // the document text came in on stdin
            Assert.DoesNotContain("--bare", seen);
        }
        finally { Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", null); }
    }

    [Fact]
    public void Api_key_sign_ins_are_detected_and_skipped()
    {
        string home = Path.Combine(Path.GetTempPath(), "pandrew-home-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(home, ".claude"));
        Directory.CreateDirectory(Path.Combine(home, ".codex"));
        var claude = new AiNamer(AiHelper.Claude, "/bin/true");
        var codex = new AiNamer(AiHelper.ChatGpt, "/bin/true");
        Assert.Null(claude.ApiBillingReason(home));
        File.WriteAllText(Path.Combine(home, ".claude", "settings.json"), "{ \"env\": { \"ANTHROPIC_API_KEY\": \"sk-x\" } }");
        Assert.NotNull(claude.ApiBillingReason(home));
        File.WriteAllText(Path.Combine(home, ".claude", "settings.json"), "{ \"apiKeyHelper\": \"~/get-key.sh\" }");
        Assert.NotNull(claude.ApiBillingReason(home));
        File.WriteAllText(Path.Combine(home, ".claude", "settings.json"), "{ }");
        File.WriteAllText(Path.Combine(home, ".claude.json"), "{ \"primaryApiKey\": \"sk-x\" }");
        Assert.NotNull(claude.ApiBillingReason(home));
        File.WriteAllText(Path.Combine(home, ".codex", "auth.json"), "{ \"OPENAI_API_KEY\": null, \"tokens\": { \"id_token\": \"t\" } }");
        Assert.Null(codex.ApiBillingReason(home));
        File.WriteAllText(Path.Combine(home, ".codex", "auth.json"), "{ \"OPENAI_API_KEY\": \"sk-x\" }");
        Assert.NotNull(codex.ApiBillingReason(home));
    }

    [Fact]
    public void Cmd_lines_quote_everything_and_refuse_percent_signs()
    {
        Assert.Equal("/d /s /c \"\"C:\\Users\\Jo & Al\\claude.cmd\" \"-p\" \"\"\"", AiNamer.CmdLine(new[] { @"C:\Users\Jo & Al\claude.cmd", "-p", "" }));
        Assert.Throws<InvalidOperationException>(() => AiNamer.CmdLine(new[] { "%PATH%" }));
    }

    [Fact]
    public void A_missing_helper_says_so()
    {
        var namer = new AiNamer(AiHelper.ChatGpt, executable: null);
        if (namer.IsInstalled) return; // codex happens to be installed here
        var info = Info("x");
        Assert.Equal("not installed", namer.Suggest(info, DocumentNamer.Suggest(info)).Problem);
    }
}

internal sealed class DocumentInfoBuilder(string text, string? title)
{
    public string Source { get; init; } = "scan";
    public DateTime Date { get; init; } = new(2025, 1, 1);
    public DocumentInfo Build()
    {
        var i = new DocumentInfo();
        typeof(DocumentInfo).GetProperty(nameof(DocumentInfo.Text))!.SetValue(i, text);
        typeof(DocumentInfo).GetProperty(nameof(DocumentInfo.Title))!.SetValue(i, title);
        typeof(DocumentInfo).GetProperty(nameof(DocumentInfo.SourceName))!.SetValue(i, Source);
        typeof(DocumentInfo).GetProperty(nameof(DocumentInfo.SourceDate))!.SetValue(i, Date);
        return i;
    }
}
