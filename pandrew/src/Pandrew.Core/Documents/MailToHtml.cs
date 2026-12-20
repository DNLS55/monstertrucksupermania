using System.Text;
using System.Text.RegularExpressions;
using MimeKit;

namespace Pandrew.Core.Documents;

/// <summary>An e-mail laid out as a web page, with its attachments saved beside it.</summary>
public sealed record MailPage(string Html, string Subject, string From, DateTimeOffset? Date, IReadOnlyList<string> Attachments);

/// <summary>Reads .eml (any mail program) and .msg (Outlook) files.</summary>
public static class MailToHtml
{
    public static bool Handles(string ext) => ext.Equals(".eml", StringComparison.OrdinalIgnoreCase) || ext.Equals(".msg", StringComparison.OrdinalIgnoreCase);

    public static MailPage Convert(string path, string attachmentDir)
    {
        Directory.CreateDirectory(attachmentDir);
        return Path.GetExtension(path).Equals(".msg", StringComparison.OrdinalIgnoreCase)
            ? FromMsg(path, attachmentDir)
            : FromEml(path, attachmentDir);
    }

    private static MailPage FromEml(string path, string dir)
    {
        var msg = MimeMessage.Load(path);
        var inline = new Dictionary<string, MimePart>(StringComparer.OrdinalIgnoreCase);
        foreach (var part in msg.BodyParts.OfType<MimePart>())
            if (!string.IsNullOrEmpty(part.ContentId)) inline[part.ContentId.Trim('<', '>')] = part;

        string body;
        var usedInline = new HashSet<MimePart>();
        if (msg.HtmlBody is { } html)
        {
            body = CleanHtml(html, cid =>
            {
                if (!inline.TryGetValue(cid, out var part)) return null;
                usedInline.Add(part);
                if (part.Content is null) return null;
                using var ms = new MemoryStream();
                part.Content.DecodeTo(ms);
                return $"data:{part.ContentType.MimeType};base64,{System.Convert.ToBase64String(ms.ToArray())}";
            });
        }
        else body = "<pre>" + TextToHtml.E(msg.TextBody ?? "") + "</pre>";

        var saved = new List<string>();
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var att in msg.Attachments)
        {
            if (att is MimePart { Content: not null } mp && !usedInline.Contains(mp))
            {
                string safe = Converter.SafeName(mp.FileName ?? "attachment");
                string target = Converter.UniquePath(dir, Path.GetFileNameWithoutExtension(safe), Path.GetExtension(safe), names);
                using var fs = File.Create(target);
                mp.Content.DecodeTo(fs);
                saved.Add(target);
            }
            else if (att is MessagePart { Message: not null } inner)
            {
                string target = Converter.UniquePath(dir, Converter.SafeName(inner.Message.Subject ?? "forwarded message"), ".eml", names);
                using var fs = File.Create(target);
                inner.Message.WriteTo(fs);
                saved.Add(target);
            }
        }

        string from = msg.From.ToString();
        DateTimeOffset? date = msg.Date == DateTimeOffset.MinValue ? null : msg.Date;
        var head = Header(msg.Subject ?? "", new[]
        {
            ("From", from), ("To", msg.To.ToString()), ("Cc", msg.Cc.ToString()),
            ("Date", date?.ToString("dddd d MMMM yyyy, HH:mm") ?? ""),
            ("Attachments", string.Join(", ", saved.Select(Path.GetFileName))),
        });
        return new MailPage(TextToHtml.Page(msg.Subject ?? "E-mail", head + body, Csp), msg.Subject ?? "", FriendlyFrom(msg.From), date, saved);
    }

    private static string FriendlyFrom(InternetAddressList from) =>
        from.Mailboxes.Select(m => string.IsNullOrWhiteSpace(m.Name) ? m.Address : m.Name).FirstOrDefault() ?? "";

    private static MailPage FromMsg(string path, string dir)
    {
        using var msg = new MsgReader.Outlook.Storage.Message(path);
        string? html = msg.BodyHtml;
        if (string.IsNullOrWhiteSpace(html) && !string.IsNullOrWhiteSpace(msg.BodyRtf))
        {
            try { html = RtfPipe.Rtf.ToHtml(msg.BodyRtf); } catch { html = null; }
        }
        string body = !string.IsNullOrWhiteSpace(html)
            ? CleanHtml(html, _ => null)
            : "<pre>" + TextToHtml.E(msg.BodyText ?? "") + "</pre>";

        var saved = new List<string>();
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var a in msg.Attachments)
        {
            if (a is MsgReader.Outlook.Storage.Attachment att && !att.IsInline && att.Data is { Length: > 0 })
            {
                string safe = Converter.SafeName(att.FileName ?? "attachment");
                string target = Converter.UniquePath(dir, Path.GetFileNameWithoutExtension(safe), Path.GetExtension(safe), names);
                File.WriteAllBytes(target, att.Data);
                saved.Add(target);
            }
            else if (a is MsgReader.Outlook.Storage.Message inner)
            {
                string target = Converter.UniquePath(dir, Converter.SafeName(inner.Subject ?? "forwarded message"), ".msg", names);
                inner.Save(target);
                saved.Add(target);
            }
        }
        string from = msg.Sender is { } s ? (string.IsNullOrWhiteSpace(s.DisplayName) ? s.Email ?? "" : s.DisplayName) : "";
        string to = string.Join("; ", msg.Recipients.Where(r => r.Type == MsgReader.Outlook.RecipientType.To).Select(r => r.DisplayName ?? r.Email));
        string cc = string.Join("; ", msg.Recipients.Where(r => r.Type == MsgReader.Outlook.RecipientType.Cc).Select(r => r.DisplayName ?? r.Email));
        DateTimeOffset? date = msg.SentOn;
        var head = Header(msg.Subject ?? "", new[]
        {
            ("From", msg.Sender is { } snd ? $"{snd.DisplayName} <{snd.Email}>" : ""), ("To", to), ("Cc", cc),
            ("Date", date?.ToString("dddd d MMMM yyyy, HH:mm") ?? ""),
            ("Attachments", string.Join(", ", saved.Select(Path.GetFileName))),
        });
        return new MailPage(TextToHtml.Page(msg.Subject ?? "E-mail", head + body, Csp), msg.Subject ?? "", from, date, saved);
    }

    private static string Header(string subject, IEnumerable<(string Label, string Value)> rows)
    {
        var sb = new StringBuilder("<div class=\"mail-head\">");
        sb.Append("<div class=\"subject\">").Append(TextToHtml.E(subject.Length > 0 ? subject : "(no subject)")).Append("</div><table>");
        foreach (var (label, value) in rows)
            if (!string.IsNullOrWhiteSpace(value))
                sb.Append("<tr><th>").Append(label).Append("</th><td>").Append(TextToHtml.E(value)).Append("</td></tr>");
        return sb.Append("</table></div>").ToString();
    }

    /// <summary>
    /// Keeps the body of an HTML mail but removes scripts, and pictures from the internet
    /// (they are often trackers that tell the sender when a mail was opened).
    /// </summary>
    /// <summary>
    /// Content-Security-Policy for mail pages: nothing may be fetched and no script may run; only pictures that came
    /// inside the mail (data: URLs) and the mail's own styles. Edge enforces it; the cleaning below is a second line.
    /// </summary>
    public const string Csp = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:\">";

    private const RegexOptions IC = RegexOptions.IgnoreCase | RegexOptions.Singleline;

    internal static string CleanHtml(string html, Func<string, string?> cidToData)
    {
        var m = Regex.Match(html, @"<body[^>]*>(.*)</body>", IC);
        string styles = string.Concat(Regex.Matches(html, @"<style[^>]*>.*?</style>", IC).Select(x => x.Value));
        string body = m.Success ? m.Groups[1].Value : html;
        string all = styles + body;
        // Repeat until nothing changes, so that pieces cannot be nested to re-form a tag (<scr<script></script>ipt>).
        for (int pass = 0; pass < 10; pass++)
        {
            string before = all;
            all = Regex.Replace(all, @"<script\b.*?(</script\s*>|$)", "", IC);
            all = Regex.Replace(all, @"</?(script|iframe|frame|frameset|object|embed|applet|link|meta|base|form|input|button|textarea|select|audio|video|source|track|portal|image|use|feimage)\b[^>]*>", "", IC);
            // Event handlers, also after a slash: <svg/onload=…>, <img src=x/onerror=…>
            all = Regex.Replace(all, @"[\s/]on[a-z]+\s*=\s*(""[^""]*""|'[^']*'|[^\s>]+)", " ", IC);
            all = Regex.Replace(all, @"(?:java|vb)script\s*:", "blocked:", IC);
            all = Regex.Replace(all, @"@import[^;]*;?", "", IC);
            if (all == before) break;
        }
        // Pictures that came inside the mail are kept as data: URLs; everything that points elsewhere is dropped.
        all = Regex.Replace(all, @"\bsrc\s*=\s*([""']?)cid:([^""'\s>]+)\1", x =>
            cidToData(x.Groups[2].Value) is { } data ? $"src=\"{data}\"" : "src=\"\"", IC);
        all = Regex.Replace(all, @"\b(src|srcset|background|poster|href|xlink:href|data|lowsrc|dynsrc|action|formaction)\s*=\s*(""(?!data:)[^""]*""|'(?!data:)[^']*'|(?![""'])(?!data:)[^\s>]+)",
            x => x.Groups[1].Value.Equals("href", StringComparison.OrdinalIgnoreCase) && IsLink(x.Groups[2].Value) ? x.Value : x.Groups[1].Value + "=\"\"", IC);
        all = Regex.Replace(all, @"url\s*\(\s*(?!['""]?\s*data:)[^)]*\)", "none", IC);
        all = Regex.Replace(all, @"\bimage-set\s*\(", "none(", IC);
        return all;
    }

    /// <summary>An ordinary link in an &lt;a&gt; tag is harmless when printed: it is not fetched, only shown.</summary>
    private static bool IsLink(string quoted)
    {
        string v = quoted.Trim('"', '\'', ' ');
        return v.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || v.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
            || v.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase) || v.StartsWith('#');
    }
}
