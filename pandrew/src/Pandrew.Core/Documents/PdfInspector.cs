using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;

namespace Pandrew.Core.Documents;

public sealed record PdfPageInfo(int Index, bool HasText, bool HasImages, string Text);

public sealed record PdfInfo(IReadOnlyList<PdfPageInfo> Pages, string? Title);

/// <summary>Looks inside a PDF: which pages already carry real text, and which are only scanned pictures.</summary>
public static class PdfInspector
{
    public static PdfInfo Inspect(string path)
    {
        try
        {
            using var doc = PdfDocument.Open(path, new ParsingOptions { UseLenientParsing = true, SkipMissingFonts = true });
            var pages = new List<PdfPageInfo>();
            string? title = null;
            foreach (var page in doc.GetPages())
            {
                int letters = page.Letters.Count(l => !string.IsNullOrWhiteSpace(l.Value));
                bool images = page.GetImages().Any();
                string text = "";
                try { text = ContentOrderTextExtractor.GetText(page); } catch { text = page.Text; }
                pages.Add(new PdfPageInfo(page.Number - 1, letters >= 12, images, text));
                if (page.Number == 1 && letters > 0) title = BiggestLine(page);
            }
            return new PdfInfo(pages, title);
        }
        catch (Exception ex) when (ex.GetType().Name.Contains("Encrypt") || ex.Message.Contains("password", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("This PDF is locked with a password.");
        }
    }

    /// <summary>The words printed largest on the page (a heading, a letterhead), in reading order.</summary>
    private static string? BiggestLine(Page page)
    {
        var words = page.GetWords().Where(w => w.Letters.Count > 0 && w.Text.Any(char.IsLetterOrDigit)).ToList();
        if (words.Count == 0) return null;
        double size(Word w) => w.Letters.Average(l => l.PointSize);
        double max = words.Max(size);
        if (max < 1) return null;
        var big = words.Where(w => size(w) >= max * 0.85).OrderByDescending(w => Math.Round(w.BoundingBox.Bottom / 4)).ThenBy(w => w.BoundingBox.Left).Take(12);
        string s = string.Join(" ", big.Select(w => w.Text)).Trim();
        return s.Length == 0 ? null : s.Length > 90 ? s[..90] : s;
    }
}
