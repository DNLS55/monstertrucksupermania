using Pandrew.Core;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using OcrLine = Pandrew.Core.OcrLine;
using OcrWord = Pandrew.Core.OcrWord;
using OcrPage = Pandrew.Core.OcrPage;

namespace Pandrew;

/// <summary>Reads text with the OCR built into Windows 10 and 11, in the languages of the user's Windows profile.</summary>
internal sealed class WindowsOcr : ITextRecognizer
{
    private readonly OcrEngine _engine;

    private WindowsOcr(OcrEngine engine) => _engine = engine;

    public string Name => $"Windows OCR ({_engine.RecognizerLanguage.DisplayName})";

    /// <summary>Null when Windows has no OCR language installed (Settings › Time &amp; language › Language › add a language with “Optical character recognition”).</summary>
    public static WindowsOcr? TryCreate()
    {
        try
        {
            var engine = OcrEngine.TryCreateFromUserProfileLanguages();
            if (engine is null)
            {
                var lang = OcrEngine.AvailableRecognizerLanguages.FirstOrDefault();
                if (lang is not null) engine = OcrEngine.TryCreateFromLanguage(lang);
            }
            return engine is null ? null : new WindowsOcr(engine);
        }
        catch { return null; }
    }

    public OcrPage? Recognize(byte[] png, int width, int height)
    {
        using var ms = new MemoryStream(png);
        using var stream = ms.AsRandomAccessStream();
        var decoder = BitmapDecoder.CreateAsync(stream).AsTask().GetAwaiter().GetResult();
        using var bitmap = decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied).AsTask().GetAwaiter().GetResult();
        var result = _engine.RecognizeAsync(bitmap).AsTask().GetAwaiter().GetResult();
        double w = bitmap.PixelWidth, h = bitmap.PixelHeight;
        var lines = new List<OcrLine>();
        foreach (var line in result.Lines)
        {
            var words = line.Words
                .Select(x => new OcrWord(x.Text, x.BoundingRect.X / w, x.BoundingRect.Y / h, x.BoundingRect.Width / w, x.BoundingRect.Height / h))
                .ToList();
            if (words.Count > 0) lines.Add(new OcrLine(words));
        }
        return new OcrPage(lines);
    }
}
