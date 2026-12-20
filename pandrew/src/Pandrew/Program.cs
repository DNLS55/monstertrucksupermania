using Pandrew.Core;
using Pandrew.Core.Audio;
using Pandrew.Core.Jazz;
using Pandrew.Core.Pdf;

namespace Pandrew;

internal static class Program
{
    /// <summary>False during the self-test, which starts the music itself.</summary>
    internal static bool AutoPlayMusic { get; private set; } = true;
    internal static void DisableAutoPlay() => AutoPlayMusic = false;

    [STAThread]
    private static int Main(string[] args)
    {
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) => Crash(e.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Crash(e.ExceptionObject as Exception);
        ApplicationConfiguration.Initialize();

        if (args.Length >= 3 && args[0] == "--selftest")
            return SelfTest.Run(args[1], args[2]);

        Application.Run(new MainForm(Settings.Load(), args.Where(a => !a.StartsWith("--"))));
        return 0;
    }

    private static void Crash(Exception? ex)
    {
        try
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Pandrew");
            Directory.CreateDirectory(dir);
            File.AppendAllText(Path.Combine(dir, "crash.log"), $"{DateTime.Now:u}\n{ex}\n\n");
        }
        catch { }
        MessageBox.Show("Sorry – Pandrew hit a problem it did not expect:\n\n" + ex?.Message +
                        "\n\nDetails were saved to %LOCALAPPDATA%\\Pandrew\\crash.log.", "Pandrew", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}

/// <summary>
/// "Pandrew.exe --selftest FIXTURES OUT": converts the test photos, renders some music, opens the real window,
/// and saves screenshots. Used by the Windows build to prove the packaged app works.
/// </summary>
internal static class SelfTest
{
    public static int Run(string fixtures, string outDir)
    {
        Directory.CreateDirectory(outDir);
        var log = new List<string>();
        bool ok = true;
        void Log(string s) { log.Add(s); File.WriteAllLines(Path.Combine(outDir, "selftest.log"), log); }

        try
        {
            var photos = Directory.GetFiles(fixtures).Where(Imaging.LooksSupported).OrderBy(x => x).ToList();
            Log($"{photos.Count} test photos");
            var one = Converter.Run(photos, new ConvertOptions { Output = Path.Combine(outDir, "all photos.pdf"), PageSize = PageSize.A4 });
            Log($"one PDF: written {one.Written.Count}, failed {one.Failed.Count} {string.Join("; ", one.Failed.Select(f => Path.GetFileName(f.File) + ": " + f.Error))}");
            ok &= one.Written.Count == 1 && one.Failed.Count == 0;
            var per = Converter.Run(photos, new ConvertOptions { Output = Path.Combine(outDir, "per photo"), Mode = OutputMode.PdfPerPhoto, PageSize = PageSize.FitPhoto, Quality = PdfQuality.Small });
            Log($"per photo: written {per.Written.Count}, failed {per.Failed.Count}");
            ok &= per.Written.Count == photos.Count;

            // Off the UI thread, as in the app: Windows OCR and the PDF renderer are asynchronous.
            ok &= Task.Run(() => AllToPdfSelfTest(Path.Combine(fixtures, "docs"), Path.Combine(outDir, "docs"), Log)).GetAwaiter().GetResult();

            var engine = new JazzEngine(seed: 2026);
            var audio = new List<float>();
            for (int i = 0; i < 3; i++) { var c = engine.Next(); audio.AddRange(c.Interleaved); Log($"jazz: {c.Tune} / {c.Section} {c.Seconds:0.0}s"); }
            using (var fs = File.Create(Path.Combine(outDir, "pandrew-trio.wav"))) WavWriter.Write(fs, audio.ToArray(), engine.SampleRate);

            Program.DisableAutoPlay();
            var docsDir = Path.Combine(fixtures, "docs");
            var shown = photos.Concat(new[] { "letter_photo.jpg", "scanned_no_text.pdf", "angebot.docx", "order.eml", "notes.md" }
                .Select(f => Path.Combine(docsDir, f)).Where(File.Exists));
            var form = new MainForm(new Settings { MusicOn = false }, shown);
            int ticks = 0;
            var timer = new System.Windows.Forms.Timer { Interval = 500 };
            timer.Tick += (_, _) =>
            {
                ticks++;
                if (ticks == 1) { form.StartMusicForTest(); form.FakeBandForTest(); }
                if (ticks == 4) form.SelectIndex(2);
                if (ticks >= 10 && (form.ThumbsLoaded || ticks > 40))
                {
                    timer.Stop();
                    Snap(form, Path.Combine(outDir, "screenshot.png"), Log);
                    form.Scene.Celebrate();
                    var t2 = new System.Windows.Forms.Timer { Interval = 700 };
                    t2.Tick += (_, _) =>
                    {
                        t2.Stop();
                        Snap(form, Path.Combine(outDir, "screenshot-celebrate.png"), Log);
                        // The naming window, as it looks while Claude and ChatGPT are being asked.
                        if (_letterInfo is not null)
                        {
                            var dlg = new NameDialog(_letterInfo, new NameService(), new Settings(), "letter_photo");
                            dlg.Shown += (_, _) =>
                            {
                                var t3 = new System.Windows.Forms.Timer { Interval = 600 };
                                t3.Tick += (_, _) => { t3.Stop(); Snap(dlg, Path.Combine(outDir, "screenshot-naming.png"), Log); dlg.Close(); };
                                t3.Start();
                            };
                            dlg.ShowDialog(form);
                        }
                        form.Close();
                    };
                    t2.Start();
                }
            };
            form.Shown += (_, _) => timer.Start();
            Application.Run(form);
            Log("window opened and closed");
        }
        catch (Exception ex)
        {
            ok = false;
            Log("FAILED: " + ex);
        }
        Log(ok ? "SELFTEST PASSED" : "SELFTEST FAILED");
        return ok ? 0 : 1;
    }

    private static Pandrew.Core.Documents.DocumentInfo? _letterInfo;

    /// <summary>Every kind of document through the real Windows tools: OCR, the PDF renderer, Edge, Office or LibreOffice.</summary>
    private static bool AllToPdfSelfTest(string docs, string outDir, Action<string> log)
    {
        if (!Directory.Exists(docs)) { log("no document fixtures"); return true; }
        Directory.CreateDirectory(outDir);
        var kit = Toolkit.Create(ocr: true, s => log("  " + s));
        log($"OCR: {kit.Ocr?.Name ?? "NOT AVAILABLE on this Windows"}");
        log("converters: " + string.Join(", ", kit.Converters.Select(c => $"{c.Name}={(c.IsAvailable ? "yes" : "no")}")));
        var names = new NameService();
        log($"Claude Code: {names.Claude.Executable ?? "not installed"}; Codex: {names.ChatGpt.Executable ?? "not installed"}");
        var files = Directory.GetFiles(docs).OrderBy(x => x).ToList();
        var per = Pandrew.Core.Documents.AllToPdf.Run(files.Select(f => new PhotoJob(f)).ToList(),
            new Pandrew.Core.Documents.AllToPdfOptions { Output = Path.Combine(outDir, "each"), Mode = OutputMode.PdfPerPhoto, Quality = PdfQuality.Small }, kit);
        bool ok = true;
        foreach (var w in per.Written)
        {
            var suggestion = Pandrew.Core.Naming.DocumentNamer.Suggest(w.Info);
            string sample = w.Info.Text.Replace('\n', ' ');
            log($"  {Path.GetFileName(w.Path)}: {w.Info.Pages} pages, OCR {w.Info.OcrPages}, {new FileInfo(w.Path).Length / 1024} KB → “{suggestion.Name}” | {(sample.Length > 90 ? sample[..90] : sample)}");
            if (Path.GetFileName(w.Path) == "letter_photo.pdf") _letterInfo = w.Info;
        }
        foreach (var f in per.Failed) log($"  left out {Path.GetFileName(f.File)}: {f.Error}");
        foreach (var n in per.Notes) log($"  note: {n}");
        // Expected: everything except the deliberately unreadable file; Office files only when a converter exists.
        bool office = kit.Converters.Any(c => c.IsAvailable && c.CanConvert(".docx"));
        var mustWork = new[] { "letter_photo.pdf", "stamped.pdf", "scan_three_pages.pdf", "scanned_no_text.pdf", "born_digital.pdf", "order.pdf", "notes.pdf", "page.pdf", "readme.pdf" }
            .Concat(office ? new[] { "angebot.pdf", "budget.pdf" } : Array.Empty<string>());
        foreach (var m in mustWork)
            if (!per.Written.Any(w => Path.GetFileName(w.Path) == m)) { log($"MISSING {m}"); ok = false; }
        if (!per.Failed.Any(f => f.File.EndsWith("mystery.xyz"))) { log("mystery.xyz should have been left out"); ok = false; }
        if (kit.Ocr is not null && _letterInfo is not null && !_letterInfo.Text.Contains("Thames", StringComparison.OrdinalIgnoreCase))
        {
            log("OCR did not read “Thames” in letter_photo.jpg"); ok = false;
        }

        var one = Pandrew.Core.Documents.AllToPdf.Run(files.Where(f => !f.EndsWith(".xyz")).Select(f => new PhotoJob(f)).ToList(),
            new Pandrew.Core.Documents.AllToPdfOptions { Output = Path.Combine(outDir, "everything.pdf"), Quality = PdfQuality.Small }, kit);
        log($"everything.pdf: {one.Written.FirstOrDefault()?.Info.Pages} pages, {(one.Written.Count > 0 ? new FileInfo(one.Written[0].Path).Length / 1024 : 0)} KB, left out {one.Failed.Count}");
        ok &= one.Written.Count == 1;
        return ok;
    }

    private static void Snap(Form form, string path, Action<string> log)
    {
        try
        {
            using var bmp = new Bitmap(form.Width, form.Height);
            form.DrawToBitmap(bmp, new Rectangle(0, 0, form.Width, form.Height));
            bmp.Save(path, System.Drawing.Imaging.ImageFormat.Png);
            log($"screenshot {Path.GetFileName(path)} {form.Width}x{form.Height}");
        }
        catch (Exception ex) { log("screenshot failed: " + ex.Message); }
        try
        {
            var b = form.Bounds;
            using var bmp = new Bitmap(b.Width, b.Height);
            using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(b.Location, Point.Empty, b.Size);
            bmp.Save(Path.ChangeExtension(path, null) + "-screen.png", System.Drawing.Imaging.ImageFormat.Png);
        }
        catch (Exception ex) { log("screen capture failed: " + ex.Message); }
    }
}
