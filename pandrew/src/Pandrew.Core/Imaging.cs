using ImageMagick;

namespace Pandrew.Core;

/// <summary>A photo decoded and re-encoded as a baseline sRGB JPEG, ready to embed in a PDF.</summary>
public sealed record PreparedImage(byte[] Jpeg, int Width, int Height);

/// <summary>A document page: the JPEG to embed, and (optionally) a greyscale PNG of the same framing for OCR.</summary>
public sealed record DocumentImage(PreparedImage Embed, byte[]? OcrPng, int OcrWidth, int OcrHeight, bool Grey);

/// <summary>What a file really is, judged by its first bytes rather than its name.</summary>
public enum SniffedFormat { Unknown, Heif, Avif, Jpeg, Png, Gif, Bmp, Tiff, WebP }

/// <summary>Quality presets for the PDF.</summary>
public enum PdfQuality
{
    /// <summary>Full resolution, JPEG quality 92.</summary>
    Best,
    /// <summary>Long side at most 3000 px, quality 85 — prints well at A4.</summary>
    Balanced,
    /// <summary>Long side at most 1600 px, quality 75 — for e-mail.</summary>
    Small,
}

public static class Imaging
{
    public static readonly string[] Extensions =
        { ".heic", ".heif", ".hif", ".avif", ".jpg", ".jpeg", ".png", ".gif", ".bmp", ".tif", ".tiff", ".webp" };

    public static bool LooksSupported(string path) =>
        Extensions.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase);

    public static SniffedFormat Sniff(ReadOnlySpan<byte> h)
    {
        if (h.Length >= 3 && h[0] == 0xFF && h[1] == 0xD8 && h[2] == 0xFF) return SniffedFormat.Jpeg;
        if (h.Length >= 8 && h[0] == 0x89 && h[1] == 'P' && h[2] == 'N' && h[3] == 'G') return SniffedFormat.Png;
        if (h.Length >= 4 && h[0] == 'G' && h[1] == 'I' && h[2] == 'F') return SniffedFormat.Gif;
        if (h.Length >= 2 && h[0] == 'B' && h[1] == 'M') return SniffedFormat.Bmp;
        if (h.Length >= 4 && (h[0] == 'I' && h[1] == 'I' && h[2] == 42 || h[0] == 'M' && h[1] == 'M' && h[3] == 42)) return SniffedFormat.Tiff;
        if (h.Length >= 12 && h[0] == 'R' && h[1] == 'I' && h[2] == 'F' && h[3] == 'F' && h[8] == 'W' && h[9] == 'E' && h[10] == 'B' && h[11] == 'P') return SniffedFormat.WebP;
        if (h.Length >= 12 && h[4] == 'f' && h[5] == 't' && h[6] == 'y' && h[7] == 'p')
        {
            // Look at the major brand and the compatible brands.
            int boxSize = (h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3];
            int end = Math.Min(Math.Max(boxSize, 16), h.Length);
            bool avif = false, heif = false;
            for (int i = 8; i + 4 <= end; i += 4)
            {
                if (i == 12) continue; // minor version
                var brand = System.Text.Encoding.ASCII.GetString(h.Slice(i, 4));
                if (brand is "avif" or "avis") avif = true;
                if (brand is "heic" or "heix" or "hevc" or "hevx" or "heim" or "heis" or "mif1" or "msf1" or "mif2") heif = true;
            }
            if (avif && !h.Slice(8, 4).SequenceEqual("heic"u8)) return SniffedFormat.Avif;
            if (heif) return SniffedFormat.Heif;
        }
        return SniffedFormat.Unknown;
    }

    public static SniffedFormat SniffFile(string path)
    {
        Span<byte> head = stackalloc byte[64];
        using var fs = File.OpenRead(path);
        int n = fs.Read(head);
        return Sniff(head[..n]);
    }

    /// <summary>How many pages a picture file holds: several for a multi-page TIFF (a fax or a scanner's output), else 1.</summary>
    public static int CountPages(string path)
    {
        if (SniffFile(path) != SniffedFormat.Tiff) return 1;
        try
        {
            using var fs = File.OpenRead(path);
            return Math.Max(1, MagickImageInfo.ReadCollection(fs, new MagickReadSettings { Format = MagickFormat.Tiff }).Count());
        }
        catch (MagickException) { return 1; }
    }

    internal static MagickImage Load(string path, int frame = 0)
    {
        var format = SniffFile(path);
        var settings = new MagickReadSettings
        {
            Format = format switch
            {
                SniffedFormat.Heif => MagickFormat.Heic,
                SniffedFormat.Avif => MagickFormat.Avif,
                SniffedFormat.Jpeg => MagickFormat.Jpeg,
                SniffedFormat.Png => MagickFormat.Png,
                SniffedFormat.Gif => MagickFormat.Gif,
                SniffedFormat.Bmp => MagickFormat.Bmp,
                SniffedFormat.Tiff => MagickFormat.Tiff,
                SniffedFormat.WebP => MagickFormat.WebP,
                _ => MagickFormat.Unknown,
            },
            FrameIndex = (uint)Math.Max(0, frame),
            FrameCount = 1,
        };
        // Read from a stream so a misleading extension cannot steer the decoder.
        using var fs = File.OpenRead(path);
        var img = new MagickImage(fs, settings);
        Normalise(img, format);
        return img;
    }

    private static void Normalise(MagickImage img, SniffedFormat format)
    {
        if (format is SniffedFormat.Heif or SniffedFormat.Avif)
        {
            // libheif has already applied the container's rotation and mirroring (irot/imir).
            // iPhones *also* write an EXIF Orientation tag; applying it again would double-rotate.
            img.Orientation = Orientation.TopLeft;
        }
        else
        {
            img.AutoOrient();
        }

        // Colour: bring wide-gamut photos (iPhone "Display P3") into sRGB, which is what PDF viewers assume.
        var profile = img.GetColorProfile();
        if (profile is not null && !(profile.Description ?? "").Contains("sRGB", StringComparison.OrdinalIgnoreCase))
        {
            try { img.TransformColorSpace(profile, ColorProfiles.SRGB); } catch (MagickException) { }
        }
        if (img.ColorSpace == ColorSpace.CMYK) img.TransformColorSpace(ColorProfiles.SRGB);

        if (img.HasAlpha)
        {
            img.BackgroundColor = MagickColors.White;
            img.Alpha(AlphaAction.Remove);
        }
        img.ColorSpace = ColorSpace.sRGB;
        img.ColorType = ColorType.TrueColor;
        img.Depth = 8;
    }

    /// <summary>
    /// Prepares one page of a document: a compact JPEG to show (greyscale when the page has no real colour) and,
    /// when <paramref name="forOcr"/> is set, a sharp greyscale PNG from the full-resolution picture to read text from.
    /// </summary>
    public static DocumentImage PrepareDocument(string path, int frame, int rotation, PdfQuality quality, bool forOcr)
    {
        using var img = Load(path, frame);
        Rotate(img, rotation);
        return PrepareDocument(img, quality, forOcr);
    }

    /// <summary>The same, for a page that a PDF renderer has already turned into a picture.</summary>
    public static DocumentImage PrepareDocument(byte[] picture, PdfQuality quality, bool forOcr)
    {
        using var img = new MagickImage(picture);
        Normalise(img, SniffedFormat.Png);
        return PrepareDocument(img, quality, forOcr);
    }

    internal static DocumentImage PrepareDocument(MagickImage img, PdfQuality quality, bool forOcr)
    {
        byte[]? ocr = null;
        int ow = 0, oh = 0;
        if (forOcr)
        {
            using var o = (MagickImage)img.Clone();
            uint longSide = Math.Max(o.Width, o.Height);
            // Windows OCR wants letters at least ~10 px tall, and refuses pictures over 10,000 px.
            if (longSide > 4000) o.Resize(new MagickGeometry(4000, 4000));
            else if (longSide < 1600) o.Resize(new Percentage(200));
            o.ColorType = ColorType.Grayscale;
            o.Format = MagickFormat.Png;
            o.Quality = 10; // fastest zlib level; this picture never leaves the computer
            ocr = o.ToByteArray();
            ow = (int)o.Width; oh = (int)o.Height;
        }

        bool grey = LooksGrey(img);
        uint maxSide = quality switch { PdfQuality.Balanced => 3000u, PdfQuality.Small => 1600u, _ => 0u };
        if (maxSide > 0 && Math.Max(img.Width, img.Height) > maxSide)
            img.Resize(new MagickGeometry(maxSide, maxSide));
        if (grey)
        {
            img.ColorType = ColorType.Grayscale;
            WhitenPaper(img);
        }
        uint q = quality switch { PdfQuality.Best => 92u, PdfQuality.Balanced => 85u, _ => 72u };
        return new DocumentImage(Encode(img, q), ocr, ow, oh, grey);
    }

    /// <summary>
    /// Makes yellowed or shadowed paper white and the ink dark, the way a scanner would. Only for grey pages,
    /// and only when the page is mostly light (paper), so a dark black-and-white photograph is left alone.
    /// </summary>
    internal static void WhitenPaper(MagickImage img)
    {
        var hist = new int[256];
        using (var small = (MagickImage)img.Clone())
        {
            small.Resize(new MagickGeometry(256, 256) { IgnoreAspectRatio = true });
            using var px = small.GetPixels();
            var v = px.ToByteArray(PixelMapping.RGB)!;
            for (int i = 0; i < v.Length; i += 3) hist[(v[i] * 299 + v[i + 1] * 587 + v[i + 2] * 114) / 1000]++;
        }
        int total = hist.Sum();
        int Percentile(double p) { int acc = 0; for (int i = 0; i < 256; i++) { acc += hist[i]; if (acc >= total * p) return i; } return 255; }
        int paper = Percentile(0.60), ink = Percentile(0.005);
        if (paper < 140 || paper >= 250 || paper - ink < 60) return; // not paper-like, or already clean
        img.Level(new Percentage(ink * 100.0 / 255 * 0.8), new Percentage(Math.Min(100, paper * 100.0 / 255 - 3)));
    }

    /// <summary>
    /// True when a page has no real colour: a printed letter photographed under a warm lamp counts as grey,
    /// a red stamp or a colour logo does not.
    /// </summary>
    internal static bool LooksGrey(MagickImage img)
    {
        using var small = (MagickImage)img.Clone();
        small.Resize(new MagickGeometry(256, 256) { IgnoreAspectRatio = true });
        using var pixels = small.GetPixels();
        var values = pixels.ToByteArray(PixelMapping.RGB)!;
        int n = values.Length / 3;
        var chroma = new int[n];
        long sr = 0, sg = 0, sb = 0;
        for (int i = 0; i < n; i++) { sr += values[3 * i]; sg += values[3 * i + 1]; sb += values[3 * i + 2]; }
        // Remove the overall colour cast (the lamp, the paper) before measuring colour.
        double cr = (double)sr / n, cg = (double)sg / n, cb = (double)sb / n, cm = (cr + cg + cb) / 3;
        for (int i = 0; i < n; i++)
        {
            double r = values[3 * i] - (cr - cm), g = values[3 * i + 1] - (cg - cm), b = values[3 * i + 2] - (cb - cm);
            chroma[i] = (int)(Math.Max(r, Math.Max(g, b)) - Math.Min(r, Math.Min(g, b)));
        }
        // Grey unless a noticeable patch (a stamp, a logo, a highlighter mark) is clearly coloured.
        int coloured = chroma.Count(c => c > 55);
        return coloured < Math.Max(12, n / 2000);
    }

    /// <summary>Decodes any supported photo and re-encodes it as a baseline 8-bit sRGB JPEG.</summary>
    public static PreparedImage Prepare(string path, PdfQuality quality = PdfQuality.Balanced, int rotation = 0)
    {
        using var img = Load(path);
        Rotate(img, rotation);
        uint maxSide = quality switch { PdfQuality.Balanced => 3000u, PdfQuality.Small => 1600u, _ => 0u };
        if (maxSide > 0 && Math.Max(img.Width, img.Height) > maxSide)
            img.Resize(new MagickGeometry(maxSide, maxSide));
        return Encode(img, quality switch { PdfQuality.Best => 92u, PdfQuality.Balanced => 85u, _ => 75u });
    }

    /// <summary>A smaller JPEG for on-screen previews and thumbnails.</summary>
    public static PreparedImage Preview(string path, uint maxSide, int rotation = 0)
    {
        using var img = Load(path);
        Rotate(img, rotation);
        if (Math.Max(img.Width, img.Height) > maxSide)
            img.Thumbnail(new MagickGeometry(maxSide, maxSide));
        return Encode(img, 88);
    }

    private static void Rotate(MagickImage img, int degrees)
    {
        int d = ((degrees % 360) + 360) % 360;
        if (d != 0) img.Rotate(d);
    }

    private static PreparedImage Encode(MagickImage img, uint q)
    {
        img.Strip();
        img.Format = MagickFormat.Jpeg;
        img.Quality = q;
        img.Settings.Interlace = Interlace.NoInterlace;
        img.Settings.SetDefine(MagickFormat.Jpeg, "sampling-factor", "4:2:0");
        var bytes = img.ToByteArray();
        return new PreparedImage(bytes, (int)img.Width, (int)img.Height);
    }
}
