namespace Pandrew.Core;

/// <summary>A recognised word. Box is in the image's own coordinates, as fractions 0–1 from the top-left.</summary>
public readonly record struct OcrWord(string Text, double X, double Y, double W, double H);

/// <summary>A line of recognised words, in reading order.</summary>
public sealed record OcrLine(IReadOnlyList<OcrWord> Words)
{
    public string Text => string.Join(" ", Words.Select(w => w.Text));
}

/// <summary>Everything recognised on one page.</summary>
public sealed record OcrPage(IReadOnlyList<OcrLine> Lines)
{
    public string Text => string.Join("\n", Lines.Select(l => l.Text));
    public static readonly OcrPage Empty = new(Array.Empty<OcrLine>());
}

/// <summary>Reads text in a picture. Pandrew's Windows app uses the OCR built into Windows.</summary>
public interface ITextRecognizer
{
    /// <summary>A short description for logs and the UI, e.g. "Windows OCR (English)".</summary>
    string Name { get; }

    /// <summary>Recognises text in a PNG image. Returns null if recognition is not possible.</summary>
    OcrPage? Recognize(byte[] png, int width, int height);
}
