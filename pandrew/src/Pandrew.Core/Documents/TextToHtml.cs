using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace Pandrew.Core.Documents;

/// <summary>Lays out plain text, Markdown and CSV files as tidy web pages, ready to print to PDF.</summary>
public static class TextToHtml
{
    public static readonly HashSet<string> Markdown = new(StringComparer.OrdinalIgnoreCase) { ".md", ".markdown", ".mdown" };
    public static readonly HashSet<string> Tables = new(StringComparer.OrdinalIgnoreCase) { ".csv", ".tsv" };
    public static readonly HashSet<string> Plain = new(StringComparer.OrdinalIgnoreCase)
    {
        ".txt", ".text", ".log", ".json", ".xml", ".yaml", ".yml", ".ini", ".cfg", ".conf", ".toml", ".sql",
        ".cs", ".js", ".ts", ".py", ".ps1", ".bat", ".cmd", ".sh", ".java", ".c", ".cpp", ".h", ".css", ".vb", ".rb", ".go", ".rs",
    };

    public static bool Handles(string ext) => Markdown.Contains(ext) || Tables.Contains(ext) || Plain.Contains(ext);

    public const string Style = """
        <style>
        @page { size: A4; margin: 18mm 16mm; }
        body { font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; font-size: 10.5pt; line-height: 1.45; color: #111; }
        h1, h2, h3, h4 { line-height: 1.2; margin: 1.1em 0 .4em; }
        h1 { font-size: 20pt; } h2 { font-size: 15pt; } h3 { font-size: 12.5pt; }
        pre, code { font-family: Consolas, "Cascadia Mono", Menlo, monospace; font-size: 9pt; }
        pre { white-space: pre-wrap; overflow-wrap: anywhere; }
        pre.block { background: #f5f5f2; padding: 8px 10px; border-radius: 4px; }
        table { border-collapse: collapse; font-size: 9pt; }
        th, td { border: 1px solid #bbb; padding: 3px 6px; vertical-align: top; text-align: left; }
        th { background: #eee; }
        blockquote { border-left: 3px solid #ccc; margin-left: 0; padding-left: 12px; color: #444; }
        .mail-head { border-bottom: 2px solid #333; margin-bottom: 14px; padding-bottom: 8px; }
        .mail-head td, .mail-head th { border: none; padding: 1px 10px 1px 0; background: none; font-size: 10pt; }
        .mail-head th { color: #555; font-weight: 600; white-space: nowrap; }
        .subject { font-size: 15pt; font-weight: 700; margin: 0 0 6px; }
        img { max-width: 100%; }
        </style>
        """;

    public static string Page(string title, string body, string extraHead = "") =>
        $"<!DOCTYPE html>\n<html><head><meta charset=\"utf-8\">{extraHead}<title>{E(title)}</title>{Style}</head><body>{body}</body></html>";

    public static string Convert(string path)
    {
        string ext = Path.GetExtension(path);
        string text = ReadText(path);
        string title = Path.GetFileNameWithoutExtension(path);
        if (Markdown.Contains(ext)) return Page(title, FromMarkdown(text));
        if (Tables.Contains(ext)) return Page(title, FromCsv(text, ext.Equals(".tsv", StringComparison.OrdinalIgnoreCase) ? '\t' : null));
        return Page(title, "<pre>" + E(text) + "</pre>");
    }

    /// <summary>Reads text in UTF-8 (with or without a BOM), UTF-16, or – for old Windows files – code page 1252.</summary>
    public static string ReadText(string path)
    {
        var bytes = File.ReadAllBytes(path);
        if (bytes.Length >= 2 && (bytes[0] == 0xFF && bytes[1] == 0xFE || bytes[0] == 0xFE && bytes[1] == 0xFF))
            return new StreamReader(new MemoryStream(bytes), detectEncodingFromByteOrderMarks: true).ReadToEnd();
        try { return new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes).TrimStart('\uFEFF'); }
        catch (DecoderFallbackException)
        {
            Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
            return Encoding.GetEncoding(1252).GetString(bytes);
        }
    }

    public static string E(string s) => WebUtility.HtmlEncode(s);

    public static string FromCsv(string text, char? delimiter = null)
    {
        var lines = text.Replace("\r\n", "\n").Split('\n');
        char d = delimiter ?? new[] { ',', ';', '\t', '|' }.OrderByDescending(c => lines.Take(5).Sum(l => l.Count(x => x == c))).First();
        var sb = new StringBuilder("<table>");
        int row = 0;
        foreach (var fields in ParseCsv(text, d))
        {
            if (row == 5000) { sb.Append("<tr><td colspan=\"99\">… (more rows not shown)</td></tr>"); break; }
            string tag = row == 0 ? "th" : "td";
            sb.Append("<tr>");
            foreach (var f in fields) sb.Append('<').Append(tag).Append('>').Append(E(f)).Append("</").Append(tag).Append('>');
            sb.Append("</tr>");
            row++;
        }
        return sb.Append("</table>").ToString();
    }

    internal static IEnumerable<List<string>> ParseCsv(string text, char d)
    {
        var row = new List<string>();
        var field = new StringBuilder();
        bool quoted = false;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            if (quoted)
            {
                if (c == '"' && i + 1 < text.Length && text[i + 1] == '"') { field.Append('"'); i++; }
                else if (c == '"') quoted = false;
                else field.Append(c);
            }
            else if (c == '"' && field.Length == 0) quoted = true;
            else if (c == d) { row.Add(field.ToString()); field.Clear(); }
            else if (c == '\n' || c == '\r')
            {
                if (c == '\r' && i + 1 < text.Length && text[i + 1] == '\n') i++;
                row.Add(field.ToString()); field.Clear();
                if (row.Count > 1 || row[0].Length > 0) yield return row;
                row = new List<string>();
            }
            else field.Append(c);
        }
        if (field.Length > 0 || row.Count > 0) { row.Add(field.ToString()); yield return row; }
    }

    /// <summary>A small Markdown reader: headings, lists, quotes, code, tables, emphasis and links.</summary>
    public static string FromMarkdown(string md)
    {
        var lines = md.Replace("\r\n", "\n").Split('\n');
        var sb = new StringBuilder();
        var para = new List<string>();
        string? list = null;
        void FlushPara() { if (para.Count > 0) { sb.Append("<p>").Append(Inline(string.Join(" ", para))).Append("</p>\n"); para.Clear(); } }
        void CloseList() { if (list is not null) { sb.Append("</").Append(list).Append(">\n"); list = null; } }

        for (int i = 0; i < lines.Length; i++)
        {
            string line = lines[i];
            string t = line.Trim();
            if (t.StartsWith("```") || t.StartsWith("~~~"))
            {
                FlushPara(); CloseList();
                var code = new StringBuilder();
                for (i++; i < lines.Length && !lines[i].Trim().StartsWith(t[..3]); i++) code.Append(lines[i]).Append('\n');
                sb.Append("<pre class=\"block\">").Append(E(code.ToString().TrimEnd('\n'))).Append("</pre>\n");
                continue;
            }
            if (t.Length == 0) { FlushPara(); CloseList(); continue; }
            var h = Regex.Match(t, @"^(#{1,6})\s+(.*?)\s*#*$");
            if (h.Success)
            {
                FlushPara(); CloseList();
                int n = h.Groups[1].Length;
                sb.Append($"<h{n}>").Append(Inline(h.Groups[2].Value)).Append($"</h{n}>\n");
                continue;
            }
            if (Regex.IsMatch(t, @"^(\*\s*){3,}$|^(-\s*){3,}$|^(_\s*){3,}$")) { FlushPara(); CloseList(); sb.Append("<hr>\n"); continue; }
            if (t.StartsWith('|') && i + 1 < lines.Length && Regex.IsMatch(lines[i + 1].Trim(), @"^\|?\s*:?-{2,}"))
            {
                FlushPara(); CloseList();
                sb.Append("<table>");
                sb.Append("<tr>").Append(string.Concat(Cells(t).Select(c => "<th>" + Inline(c) + "</th>"))).Append("</tr>");
                for (i += 2; i < lines.Length && lines[i].Trim().StartsWith('|'); i++)
                    sb.Append("<tr>").Append(string.Concat(Cells(lines[i].Trim()).Select(c => "<td>" + Inline(c) + "</td>"))).Append("</tr>");
                i--;
                sb.Append("</table>\n");
                continue;
            }
            var li = Regex.Match(line, @"^\s*([-*+]|\d+[.)])\s+(.*)$");
            if (li.Success)
            {
                FlushPara();
                string kind = char.IsDigit(li.Groups[1].Value[0]) ? "ol" : "ul";
                if (list != kind) { CloseList(); sb.Append('<').Append(kind).Append(">\n"); list = kind; }
                string item = Regex.Replace(li.Groups[2].Value, @"^\[( |x|X)\]\s*", m => m.Groups[1].Value == " " ? "☐ " : "☑ ");
                sb.Append("<li>").Append(Inline(item)).Append("</li>\n");
                continue;
            }
            if (t.StartsWith('>')) { FlushPara(); CloseList(); sb.Append("<blockquote>").Append(Inline(t.TrimStart('>', ' '))).Append("</blockquote>\n"); continue; }
            if (line.StartsWith("    ") || line.StartsWith('\t'))
            {
                FlushPara(); CloseList();
                sb.Append("<pre class=\"block\">").Append(E(line.TrimStart())).Append("</pre>\n");
                continue;
            }
            CloseList();
            para.Add(t);
        }
        FlushPara(); CloseList();
        return sb.ToString();
    }

    private static IEnumerable<string> Cells(string row) => row.Trim().Trim('|').Split('|').Select(c => c.Trim());

    private static string Inline(string s)
    {
        var codes = new List<string>();
        s = Regex.Replace(s, "`([^`]+)`", m => { codes.Add(m.Groups[1].Value); return $"\u0001{codes.Count - 1}\u0002"; });
        s = E(s);
        s = Regex.Replace(s, @"!\[([^\]]*)\]\(([^)\s]+)[^)]*\)", m => $"<img alt=\"{m.Groups[1].Value}\" src=\"{m.Groups[2].Value}\">");
        s = Regex.Replace(s, @"\[([^\]]+)\]\(([^)\s]+)[^)]*\)", m => $"<a href=\"{m.Groups[2].Value}\">{m.Groups[1].Value}</a>");
        s = Regex.Replace(s, @"(\*\*|__)(.+?)\1", "<strong>$2</strong>");
        s = Regex.Replace(s, @"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?!\w)", "<em>$1</em>");
        s = Regex.Replace(s, @"~~(.+?)~~", "<del>$1</del>");
        s = Regex.Replace(s, "\u0001(\\d+)\u0002", m => "<code>" + E(codes[int.Parse(m.Groups[1].Value)]) + "</code>");
        return s;
    }
}
