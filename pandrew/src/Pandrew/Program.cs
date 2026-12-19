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

            var engine = new JazzEngine(seed: 2026);
            var audio = new List<float>();
            for (int i = 0; i < 3; i++) { var c = engine.Next(); audio.AddRange(c.Interleaved); Log($"jazz: {c.Tune} / {c.Section} {c.Seconds:0.0}s"); }
            using (var fs = File.Create(Path.Combine(outDir, "pandrew-trio.wav"))) WavWriter.Write(fs, audio.ToArray(), engine.SampleRate);

            Program.DisableAutoPlay();
            var form = new MainForm(new Settings { MusicOn = false }, photos);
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
                    t2.Tick += (_, _) => { t2.Stop(); Snap(form, Path.Combine(outDir, "screenshot-celebrate.png"), Log); form.Close(); };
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
