namespace Pandrew.Core.Documents;

/// <summary>Converts office documents with LibreOffice, if it is installed. Free, and handles almost every format.</summary>
public sealed class LibreOfficeConverter : IDocumentConverter
{
    private static readonly HashSet<string> Exts = new(StringComparer.OrdinalIgnoreCase)
    {
        ".doc", ".docx", ".docm", ".dot", ".dotx", ".odt", ".ott", ".rtf", ".wpd", ".wps", ".pages", ".abw", ".fodt",
        ".xls", ".xlsx", ".xlsm", ".xlsb", ".ods", ".ots", ".csv", ".tsv", ".numbers", ".fods",
        ".ppt", ".pptx", ".pptm", ".pps", ".ppsx", ".odp", ".otp", ".key", ".fodp",
        ".odg", ".vsd", ".vsdx", ".pub", ".cdr", ".svg", ".wmf", ".emf",
        ".html", ".htm", ".xhtml", ".txt",
    };

    private readonly string? _exe;
    private readonly string _profile;

    public LibreOfficeConverter(string? profileDir = null)
    {
        _exe = Locate();
        _profile = profileDir ?? Path.Combine(Path.GetTempPath(), "pandrew-libreoffice-profile");
    }

    public string Name => "LibreOffice";
    public bool IsAvailable => _exe is not null;
    public bool CanConvert(string extension) => Exts.Contains(extension);

    public static string? Locate()
    {
        var pf = Environment.GetEnvironmentVariable("ProgramFiles") ?? @"C:\Program Files";
        var pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? @"C:\Program Files (x86)";
        return ProcessRunner.Find("soffice",
            Path.Combine(pf, "LibreOffice", "program", "soffice.exe"),
            Path.Combine(pf86, "LibreOffice", "program", "soffice.exe"),
            "/usr/bin/soffice", "/usr/lib/libreoffice/program/soffice",
            "/Applications/LibreOffice.app/Contents/MacOS/soffice");
    }

    public void Convert(string input, string outputPdf, CancellationToken ct)
    {
        if (_exe is null) throw new InvalidOperationException("LibreOffice is not installed.");
        // Work on a copy with a plain name in a private folder: no clashes with a file the user has open.
        string work = Path.Combine(Path.GetTempPath(), "pandrew-lo-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(work);
        try
        {
            string ext = Path.GetExtension(input).ToLowerInvariant();
            string copy = Path.Combine(work, "document" + ext);
            File.Copy(input, copy);
            string filter = ext is ".html" or ".htm" or ".xhtml" ? "pdf:writer_web_pdf_Export" : "pdf";
            var profileUri = new Uri(Path.GetFullPath(_profile) + Path.DirectorySeparatorChar).AbsoluteUri;
            var outcome = ProcessRunner.Run(_exe, new[]
            {
                "-env:UserInstallation=" + profileUri, "--headless", "--invisible", "--norestore", "--nolockcheck",
                "--nodefault", "--nofirststartwizard", "--convert-to", filter, "--outdir", work, copy,
            }, workingDir: work, timeout: TimeSpan.FromMinutes(3), ct: ct);
            string produced = Path.Combine(work, "document.pdf");
            // On Windows soffice.exe can return before soffice.bin has finished writing.
            for (int i = 0; i < 50 && !IsComplete(produced); i++) { ct.ThrowIfCancellationRequested(); Thread.Sleep(200); }
            if (!IsComplete(produced))
                throw new InvalidOperationException(outcome.TimedOut ? "LibreOffice took too long." :
                    "LibreOffice could not convert this file. " + FirstLine(outcome.Stderr + outcome.Stdout));
            File.Copy(produced, outputPdf, overwrite: true);
        }
        finally
        {
            try { Directory.Delete(work, recursive: true); } catch { }
        }
    }

    private static bool IsComplete(string pdf)
    {
        try
        {
            if (!File.Exists(pdf)) return false;
            using var fs = new FileStream(pdf, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (fs.Length < 64) return false;
            fs.Seek(-32, SeekOrigin.End);
            var tail = new byte[32];
            fs.ReadExactly(tail);
            return System.Text.Encoding.ASCII.GetString(tail).Contains("%%EOF");
        }
        catch (IOException) { return false; }
    }

    private static string FirstLine(string s) => s.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault() ?? "";
}
