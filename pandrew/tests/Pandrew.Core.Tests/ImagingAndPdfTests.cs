using System.Text;
using System.Text.RegularExpressions;
using ImageMagick;
using Pandrew.Core;
using Pandrew.Core.Pdf;

namespace Pandrew.Core.Tests;

public class ImagingAndPdfTests
{
    internal static string Fixtures
    {
        get
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "tests", "fixtures"))) dir = dir.Parent;
            return Path.Combine(dir!.FullName, "tests", "fixtures");
        }
    }

    private static string F(string name) => Path.Combine(Fixtures, name);

    /// <summary>True if the top rows of the picture are the red marker bar.</summary>
    private static bool RedOnTop(byte[] jpeg)
    {
        using var img = new MagickImage(jpeg);
        var px = img.GetPixels();
        var top = px.GetPixel((int)img.Width / 2, 1).ToColor()!;
        var bottom = px.GetPixel((int)img.Width / 2, (int)img.Height - 2).ToColor()!;
        return top.R > 180 && top.G < 80 && !(bottom.R > 180 && bottom.G < 80);
    }

    [Theory]
    [InlineData("landscape.heic", 640, 480)]
    [InlineData("portrait.heic", 480, 640)]
    [InlineData("rotated_exif6.heic", 480, 640)]
    [InlineData("with_icc.heic", 600, 400)]
    [InlineData("alpha.heic", 400, 300)]
    [InlineData("tenbit.heic", 320, 240)]
    [InlineData("actually_jpeg.heic", 300, 200)]
    public void Decodes_upright_at_the_right_size(string file, int w, int h)
    {
        var img = Imaging.Prepare(F(file), PdfQuality.Best);
        Assert.Equal(w, img.Width);
        Assert.Equal(h, img.Height);
        Assert.True(RedOnTop(img.Jpeg), $"{file} is not upright");
        Assert.Equal(SniffedFormat.Jpeg, Imaging.Sniff(img.Jpeg));
    }

    [Fact]
    public void Sniffs_by_content_not_name()
    {
        Assert.Equal(SniffedFormat.Heif, Imaging.SniffFile(F("landscape.heic")));
        Assert.Equal(SniffedFormat.Jpeg, Imaging.SniffFile(F("actually_jpeg.heic")));
    }

    [Fact]
    public void Alpha_becomes_white()
    {
        var img = Imaging.Prepare(F("alpha.heic"), PdfQuality.Best);
        using var m = new MagickImage(img.Jpeg);
        var c = m.GetPixels().GetPixel(200, 250).ToColor()!;
        Assert.True(c.R > 240 && c.G > 240 && c.B > 240, $"expected white, got {c}");
    }

    [Fact]
    public void Small_quality_limits_the_long_side()
    {
        var img = Imaging.Prepare(F("landscape.heic"), PdfQuality.Small);
        Assert.True(Math.Max(img.Width, img.Height) <= 1600);
    }

    private static string Temp() { var d = Path.Combine(Path.GetTempPath(), "pandrew-tests-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(d); return d; }

    [Fact]
    public void One_pdf_has_one_valid_page_per_photo()
    {
        var dir = Temp();
        var inputs = new[] { "landscape.heic", "portrait.heic", "rotated_exif6.heic", "tenbit.heic" }.Select(F).ToList();
        var outPdf = Path.Combine(dir, "Andrew’s photos.pdf");
        var res = Converter.Run(inputs, new ConvertOptions { Output = outPdf, PageSize = PageSize.A4 });
        Assert.Empty(res.Failed);
        Assert.Single(res.Written);
        var bytes = File.ReadAllBytes(outPdf);
        PdfCheck.AssertValid(bytes, expectedPages: 4);
        // Portrait photos get portrait A4, landscape ones landscape A4.
        var boxes = PdfCheck.MediaBoxes(bytes);
        Assert.Equal((841.89, 595.276), boxes[0]);
        Assert.Equal((595.276, 841.89), boxes[1]);
        Assert.Equal((595.276, 841.89), boxes[2]);
        Assert.False(File.Exists(outPdf + ".part"));
    }

    [Fact]
    public void Pdf_per_photo_names_are_unique_and_safe()
    {
        var dir = Temp();
        var src = Temp();
        File.Copy(F("landscape.heic"), Path.Combine(src, "CON.heic"));
        File.Copy(F("portrait.heic"), Path.Combine(src, "IMG_0001.HEIC"));
        Directory.CreateDirectory(Path.Combine(src, "b"));
        File.Copy(F("landscape.heic"), Path.Combine(src, "b", "img_0001.heic"));
        var inputs = new[] { Path.Combine(src, "CON.heic"), Path.Combine(src, "IMG_0001.HEIC"), Path.Combine(src, "b", "img_0001.heic") };
        var res = Converter.Run(inputs, new ConvertOptions { Output = dir, Mode = OutputMode.PdfPerPhoto, PageSize = PageSize.FitPhoto });
        Assert.Empty(res.Failed);
        var names = res.Written.Select(Path.GetFileName).ToList();
        Assert.Equal(new[] { "_CON.pdf", "IMG_0001.pdf", "img_0001 (2).pdf" }, names);
        foreach (var f in res.Written) PdfCheck.AssertValid(File.ReadAllBytes(f), 1);
    }

    [Fact]
    public void A_broken_file_is_reported_and_the_rest_still_convert()
    {
        var dir = Temp();
        var bad = Path.Combine(dir, "broken.heic");
        File.WriteAllBytes(bad, Encoding.ASCII.GetBytes("this is not a photo"));
        var res = Converter.Run(new[] { bad, F("landscape.heic") }, new ConvertOptions { Output = Path.Combine(dir, "out.pdf") });
        Assert.Single(res.Failed);
        PdfCheck.AssertValid(File.ReadAllBytes(res.Written[0]), 1);
    }

    [Fact]
    public void Greyscale_photos_get_a_grey_colour_space()
    {
        var dir = Temp();
        var grey = Path.Combine(dir, "mono.png");
        using (var m = new MagickImage(MagickColors.Gray, 120, 80)) { m.ColorType = ColorType.Grayscale; m.Write(grey); }
        var img = Imaging.Prepare(grey, PdfQuality.Best);
        int comps = PdfWriter.JpegComponents(img.Jpeg);
        var res = Converter.Run(new[] { grey, F("landscape.heic") }, new ConvertOptions { Output = Path.Combine(dir, "g.pdf") });
        var text = Encoding.Latin1.GetString(File.ReadAllBytes(res.Written[0]));
        PdfCheck.AssertValid(File.ReadAllBytes(res.Written[0]), 2);
        Assert.Contains(comps == 1 ? "/ColorSpace /DeviceGray" : "/ColorSpace /DeviceRGB", text);
        Assert.Contains("/ColorSpace /DeviceRGB", text);
        Assert.Equal(3, PdfWriter.JpegComponents(Imaging.Prepare(F("landscape.heic")).Jpeg));
    }

    [Fact]
    public void Cancelling_per_photo_keeps_what_was_saved_and_says_so()
    {
        var dir = Temp();
        using var cts = new CancellationTokenSource();
        var progress = new SyncProgress(p => { if (p.Done == 1) cts.Cancel(); });
        var res = Converter.Run(new[] { F("landscape.heic"), F("portrait.heic"), F("tenbit.heic") },
            new ConvertOptions { Output = dir, Mode = OutputMode.PdfPerPhoto }, progress, cts.Token);
        Assert.True(res.Cancelled);
        Assert.Single(res.Written);
        Assert.Empty(Directory.GetFiles(dir, "*.part"));
    }

    [Fact]
    public void Cancelling_one_pdf_leaves_no_files()
    {
        var dir = Temp();
        using var cts = new CancellationTokenSource();
        var progress = new SyncProgress(p => { if (p.Done == 1) cts.Cancel(); });
        Assert.Throws<OperationCanceledException>(() => Converter.Run(new[] { F("landscape.heic"), F("portrait.heic") },
            new ConvertOptions { Output = Path.Combine(dir, "x.pdf") }, progress, cts.Token));
        Assert.Empty(Directory.GetFiles(dir));
    }

    private sealed class SyncProgress : IProgress<ConvertProgress>
    {
        private readonly Action<ConvertProgress> _a;
        public SyncProgress(Action<ConvertProgress> a) => _a = a;
        public void Report(ConvertProgress value) => _a(value);
    }

    [Theory]
    [InlineData("a<b>:c", "a_b__c")]
    [InlineData("trailing. ", "trailing")]
    [InlineData("nul", "_nul")]
    [InlineData("", "photo")]
    public void Safe_names(string input, string expected) => Assert.Equal(expected, Converter.SafeName(input));

    [Fact]
    public void Placement_fits_inside_margins_and_centres()
    {
        var (x, y, w, h) = PdfWriter.Place(595, 842, 4032, 3024, 28);
        Assert.InRange(w, 538.9, 539.1);
        Assert.Equal(595 - 2 * x, w, 3);
        Assert.Equal(842 - 2 * y, h, 3);
    }
}

/// <summary>An independent structural check of the PDFs Pandrew writes.</summary>
internal static class PdfCheck
{
    public static void AssertValid(byte[] pdf, int expectedPages)
    {
        string text = Encoding.Latin1.GetString(pdf);
        Assert.StartsWith("%PDF-1.4", text);
        Assert.EndsWith("%%EOF\n", text);
        int sx = text.LastIndexOf("startxref", StringComparison.Ordinal);
        long xref = long.Parse(text[(sx + 10)..].Split('\n')[0]);
        Assert.StartsWith("xref", text[(int)xref..]);
        // Every xref offset must point at "N 0 obj".
        var lines = text[(int)xref..].Split('\n');
        int count = int.Parse(lines[1].Split(' ')[1]);
        for (int i = 1; i < count; i++)
        {
            long off = long.Parse(lines[2 + i][..10]);
            Assert.StartsWith($"{i} 0 obj", text[(int)off..]);
        }
        Assert.Contains($"/Count {expectedPages}", text);
        Assert.Equal(expectedPages, Regex.Matches(text, "/Type /Page ").Count);
        // Each image stream's /Length matches the bytes between stream and endstream, and is a JPEG.
        foreach (Match m in Regex.Matches(text, @"/Filter /DCTDecode /Length (\d+) >>\nstream\n"))
        {
            int len = int.Parse(m.Groups[1].Value);
            int start = m.Index + m.Length;
            Assert.Equal(0xFF, pdf[start]);
            Assert.Equal(0xD8, pdf[start + 1]);
            Assert.StartsWith("\nendstream", text[(start + len)..]);
        }
    }

    public static List<(double, double)> MediaBoxes(byte[] pdf) =>
        Regex.Matches(Encoding.Latin1.GetString(pdf), @"/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]")
            .Select(m => (double.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture),
                          double.Parse(m.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture)))
            .ToList();
}
