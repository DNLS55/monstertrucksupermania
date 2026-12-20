using System.Diagnostics;
using System.Runtime.InteropServices;
using Pandrew.Core.Documents;

namespace Pandrew;

/// <summary>
/// Converts with Microsoft Word, Excel or PowerPoint when they are installed: the most faithful result for
/// Office files. The application runs hidden, opens the file read-only, and is closed again afterwards.
/// </summary>
internal sealed class OfficeConverter : IDocumentConverter
{
    public enum App { Word, Excel, PowerPoint }

    private static readonly Dictionary<App, string[]> Exts = new()
    {
        [App.Word] = new[] { ".doc", ".docx", ".docm", ".dot", ".dotx", ".dotm", ".rtf", ".odt", ".wpd", ".wps" },
        [App.Excel] = new[] { ".xls", ".xlsx", ".xlsm", ".xlsb", ".ods", ".csv" },
        [App.PowerPoint] = new[] { ".ppt", ".pptx", ".pptm", ".pps", ".ppsx", ".pot", ".potx", ".odp" },
    };

    private readonly App _app;
    private readonly Type? _type;

    public OfficeConverter(App app)
    {
        _app = app;
        try { _type = Type.GetTypeFromProgID(app + ".Application", throwOnError: false); } catch { _type = null; }
    }

    public string Name => "Microsoft " + _app;
    public bool IsAvailable => _type is not null;
    public bool CanConvert(string extension) => Exts[_app].Contains(extension, StringComparer.OrdinalIgnoreCase);

    public void Convert(string input, string outputPdf, CancellationToken ct)
    {
        Exception? error = null;
        var started = DateTime.Now;
        var before = OfficePids();
        // Office automation wants a single-threaded apartment; a dialog box inside Office would block forever,
        // so the work runs on its own thread with a time limit.
        var thread = new Thread(() =>
        {
            try { Run(Path.GetFullPath(input), Path.GetFullPath(outputPdf)); }
            catch (Exception ex) { error = ex; }
        }) { IsBackground = true };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        var limit = TimeSpan.FromMinutes(3);
        while (!thread.Join(200))
        {
            if (ct.IsCancellationRequested || DateTime.Now - started > limit)
            {
                KillOurs(before);
                ct.ThrowIfCancellationRequested();
                throw new InvalidOperationException($"{Name} took too long (it may be showing a message box).");
            }
        }
        if (error is not null) throw new InvalidOperationException($"{Name}: {Inner(error).Message}");
        if (!File.Exists(outputPdf)) throw new InvalidOperationException($"{Name} did not produce a PDF.");
    }

    private static Exception Inner(Exception e) => e is System.Reflection.TargetInvocationException { InnerException: { } i } ? i : e;

    private void Run(string input, string output)
    {
        dynamic? app = null, doc = null;
        bool alreadyInUse = false;
        try
        {
            app = Activator.CreateInstance(_type!)!;
            switch (_app)
            {
                case App.Word:
                    alreadyInUse = app.Documents.Count > 0;
                    app.DisplayAlerts = 0; // wdAlertsNone
                    app.AutomationSecurity = 3; // msoAutomationSecurityForceDisable: no macros
                    if (!alreadyInUse) app.Visible = false;
                    // FileName, ConfirmConversions, ReadOnly, AddToRecentFiles, PasswordDocument: a wrong dummy password makes a
                    // protected file fail at once instead of showing a password box nobody can see.
                    doc = app.Documents.Open(input, false, true, false, "pandrew-no-password");
                    doc.ExportAsFixedFormat(output, 17); // wdExportFormatPDF
                    doc.Close(0);
                    break;
                case App.Excel:
                    alreadyInUse = app.Workbooks.Count > 0;
                    app.DisplayAlerts = false;
                    app.AutomationSecurity = 3;
                    if (!alreadyInUse) app.Visible = false;
                    doc = app.Workbooks.Open(input, 0, true, Type.Missing, "pandrew-no-password"); // Filename, UpdateLinks, ReadOnly, Format, Password
                    doc.ExportAsFixedFormat(0, output); // xlTypePDF
                    doc.Close(false);
                    break;
                case App.PowerPoint:
                    // PowerPoint runs only once: this may be the copy the user is working in. Never close that one.
                    alreadyInUse = app.Presentations.Count > 0;
                    app.AutomationSecurity = 3;
                    doc = app.Presentations.Open(input, -1, 0, 0); // FileName, ReadOnly, Untitled, WithWindow
                    doc.SaveAs(output, 32); // ppSaveAsPDF
                    doc.Close();
                    break;
            }
        }
        finally
        {
            if (!alreadyInUse) try { app?.Quit(); } catch { }
            if (doc is not null) try { Marshal.FinalReleaseComObject(doc); } catch { }
            if (app is not null) try { Marshal.FinalReleaseComObject(app); } catch { }
        }
    }

    private string ExeName => _app switch { App.Word => "WINWORD", App.Excel => "EXCEL", _ => "POWERPNT" };

    private HashSet<int> OfficePids() => Process.GetProcessesByName(ExeName).Select(p => p.Id).ToHashSet();

    /// <summary>Stops only an Office process that Pandrew itself started (one that was not running before).</summary>
    private void KillOurs(HashSet<int> before)
    {
        foreach (var p in Process.GetProcessesByName(ExeName))
        {
            try { if (!before.Contains(p.Id)) p.Kill(); } catch { }
        }
    }
}

/// <summary>
/// Prints web pages (and the pages Pandrew lays out for text, Markdown and e-mails) with Microsoft Edge,
/// which comes with Windows. Runs headless with a throw-away profile, so the user's browser is not touched.
/// </summary>
internal sealed class EdgeConverter : IDocumentConverter
{
    private static readonly string[] Exts = { ".html", ".htm", ".xhtml", ".svg", ".mht", ".mhtml" };
    private readonly string? _exe;

    public EdgeConverter()
    {
        string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? @"C:\Program Files (x86)";
        string pf = Environment.GetEnvironmentVariable("ProgramFiles") ?? @"C:\Program Files";
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        _exe = new[]
        {
            Path.Combine(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(pf, "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(pf86, "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(local, "Google", "Chrome", "Application", "chrome.exe"),
        }.FirstOrDefault(File.Exists);
    }

    public string Name => _exe?.EndsWith("chrome.exe", StringComparison.OrdinalIgnoreCase) == true ? "Google Chrome" : "Microsoft Edge";
    public bool IsAvailable => _exe is not null;
    public bool CanConvert(string extension) => Exts.Contains(extension, StringComparer.OrdinalIgnoreCase);

    public void Convert(string input, string outputPdf, CancellationToken ct)
    {
        string profile = Path.Combine(Path.GetTempPath(), "pandrew-edge-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(profile);
        try
        {
            string output = Path.GetFullPath(outputPdf);
            var r = ProcessRunner.Run(_exe!, new[]
            {
                "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
                "--disable-sync", "--disable-background-networking", "--user-data-dir=" + profile,
                "--no-pdf-header-footer", "--run-all-compositor-stages-before-draw", "--virtual-time-budget=4000",
                "--print-to-pdf=" + output, new Uri(Path.GetFullPath(input)).AbsoluteUri,
            }, timeout: TimeSpan.FromSeconds(90), ct: ct);
            for (int i = 0; i < 20 && !(File.Exists(output) && new FileInfo(output).Length > 0); i++) Thread.Sleep(150);
            if (!File.Exists(output) || new FileInfo(output).Length == 0)
                throw new InvalidOperationException(r.TimedOut ? $"{Name} took too long." : $"{Name} could not print this page.");
        }
        finally
        {
            for (int i = 0; i < 5; i++)
            {
                try { Directory.Delete(profile, recursive: true); break; } catch { Thread.Sleep(300); }
            }
        }
    }
}

internal static class Toolkit
{
    /// <summary>Everything this computer offers, best first. Built once: looking up Office takes a moment.</summary>
    public static DocumentToolkit Create(bool ocr, Action<string>? log = null)
    {
        string loProfile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Pandrew", "libreoffice-profile");
        return new DocumentToolkit
        {
            Ocr = ocr ? WindowsOcr.TryCreate() : null,
            Rasterizer = new WindowsPdfRenderer(),
            Converters = new IDocumentConverter[]
            {
                new OfficeConverter(OfficeConverter.App.Word),
                new OfficeConverter(OfficeConverter.App.Excel),
                new OfficeConverter(OfficeConverter.App.PowerPoint),
                new EdgeConverter(),
                new LibreOfficeConverter(loProfile),
            },
            Log = log,
        };
    }
}
