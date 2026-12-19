using System.Text;
using Pandrew.Core.Pdf;

namespace Pandrew.Core;

public enum OutputMode { OnePdf, PdfPerPhoto }

public sealed class ConvertOptions
{
    public OutputMode Mode { get; init; } = OutputMode.OnePdf;
    public PageSize PageSize { get; init; } = PageSize.A4;
    public PdfQuality Quality { get; init; } = PdfQuality.Balanced;
    public double MarginPt { get; init; } = 28;
    /// <summary>For <see cref="OutputMode.OnePdf"/>: the PDF file. For <see cref="OutputMode.PdfPerPhoto"/>: the folder.</summary>
    public required string Output { get; init; }
}

/// <summary>A photo to convert, with an extra clockwise rotation chosen by the user.</summary>
public readonly record struct PhotoJob(string Path, int Rotation = 0);

public readonly record struct ConvertProgress(int Done, int Total, string CurrentFile);

public sealed class ConvertResult
{
    public List<string> Written { get; } = new();
    public List<(string File, string Error)> Failed { get; } = new();
    public bool Cancelled { get; set; }
}

/// <summary>Turns photos into PDFs.</summary>
public static class Converter
{
    public static ConvertResult Run(IReadOnlyList<string> inputs, ConvertOptions o,
        IProgress<ConvertProgress>? progress = null, CancellationToken ct = default) =>
        Run(inputs.Select(p => new PhotoJob(p)).ToList(), o, progress, ct);

    public static ConvertResult Run(IReadOnlyList<PhotoJob> jobs, ConvertOptions o,
        IProgress<ConvertProgress>? progress = null, CancellationToken ct = default)
    {
        var inputs = jobs.Select(j => j.Path).ToList();
        var result = new ConvertResult();
        if (inputs.Count == 0) return result;

        if (o.Mode == OutputMode.OnePdf)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(o.Output))!);
            string tmp = o.Output + ".part";
            try
            {
                using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16))
                {
                    var pdf = new PdfWriter(fs, Path.GetFileNameWithoutExtension(o.Output));
                    for (int i = 0; i < inputs.Count; i++)
                    {
                        progress?.Report(new ConvertProgress(i, inputs.Count, Path.GetFileName(inputs[i])));
                        ct.ThrowIfCancellationRequested();
                        PreparedImage img;
                        try { img = Imaging.Prepare(inputs[i], o.Quality, jobs[i].Rotation); }
                        catch (Exception ex) when (ex is not OperationCanceledException) { result.Failed.Add((inputs[i], Friendly(ex))); continue; }
                        // A write error here is not "one bad photo": let it end the job so the .part file is removed.
                        pdf.AddJpegPage(img, o.PageSize, o.MarginPt);
                    }
                    if (pdf.PageCount == 0) { fs.Close(); File.Delete(tmp); return result; }
                    pdf.Finish();
                }
                string final = MoveIntoPlace(tmp, o.Output);
                result.Written.Add(final);
            }
            catch
            {
                TryDelete(tmp);
                throw;
            }
        }
        else
        {
            Directory.CreateDirectory(o.Output);
            var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < inputs.Count; i++)
            {
                progress?.Report(new ConvertProgress(i, inputs.Count, Path.GetFileName(inputs[i])));
                if (ct.IsCancellationRequested) { result.Cancelled = true; return result; }
                string target = UniquePath(o.Output, SafeName(Path.GetFileNameWithoutExtension(inputs[i])), ".pdf", used);
                string tmp = target + ".part";
                try
                {
                    var img = Imaging.Prepare(inputs[i], o.Quality, jobs[i].Rotation);
                    using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write))
                    {
                        var pdf = new PdfWriter(fs, Path.GetFileNameWithoutExtension(target));
                        pdf.AddJpegPage(img, o.PageSize, o.MarginPt);
                        pdf.Finish();
                    }
                    result.Written.Add(MoveIntoPlace(tmp, target));
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    TryDelete(tmp);
                    result.Failed.Add((inputs[i], Friendly(ex)));
                }
            }
        }
        progress?.Report(new ConvertProgress(inputs.Count, inputs.Count, ""));
        return result;
    }

    private static void TryDelete(string p) { try { File.Delete(p); } catch { } }

    /// <summary>Renames the finished file into place; if the target is locked (open in a viewer), uses "name (2).pdf".</summary>
    private static string MoveIntoPlace(string tmp, string target)
    {
        try
        {
            File.Move(tmp, target, overwrite: true);
            return target;
        }
        catch (IOException)
        {
            string dir = Path.GetDirectoryName(target)!;
            string alt = UniquePath(dir, Path.GetFileNameWithoutExtension(target), ".pdf", new HashSet<string>());
            File.Move(tmp, alt);
            return alt;
        }
        catch (UnauthorizedAccessException)
        {
            string dir = Path.GetDirectoryName(target)!;
            string alt = UniquePath(dir, Path.GetFileNameWithoutExtension(target), ".pdf", new HashSet<string>());
            File.Move(tmp, alt);
            return alt;
        }
    }

    private static readonly HashSet<string> Reserved = new(StringComparer.OrdinalIgnoreCase)
    {
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    };

    /// <summary>A file name that Windows accepts.</summary>
    public static string SafeName(string name)
    {
        var sb = new StringBuilder();
        foreach (char c in name.Normalize(NormalizationForm.FormC))
            sb.Append(c < 32 || "<>:\"/\\|?*".Contains(c) ? '_' : c);
        string s = sb.ToString().Trim().TrimEnd('.', ' ');
        if (s.Length == 0) s = "photo";
        if (Reserved.Contains(s.Split('.')[0])) s = "_" + s;
        if (s.Length > 120) s = s[..120].TrimEnd('.', ' ');
        return s;
    }

    public static string UniquePath(string dir, string stem, string ext, HashSet<string> used)
    {
        for (int n = 1; ; n++)
        {
            string name = n == 1 ? stem + ext : $"{stem} ({n}){ext}";
            string full = Path.Combine(dir, name);
            if (!used.Contains(name) && !File.Exists(full)) { used.Add(name); return full; }
        }
    }

    public static string Friendly(Exception ex) => ex switch
    {
        ImageMagick.MagickException => "This file could not be read as a photo (" + ex.Message.Split('\n')[0].Split(" @ ")[0] + ").",
        UnauthorizedAccessException => "Windows refused access to this file or folder.",
        FileNotFoundException => "The file is no longer there.",
        IOException io when (io.HResult & 0xFFFF) == 112 => "The disk is full.",
        _ => ex.Message,
    };
}
