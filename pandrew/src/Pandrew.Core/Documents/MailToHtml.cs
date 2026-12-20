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
            if (att is MimePart mp && !usedInline.Contains(mp))
            {
                string target = Converter.UniquePath(dir, Path.GetFileNameWithoutExtension(Converter.SafeName(mp.FileName ?? "attachment")),
                    Path.GetExtension(mp.FileName ?? ""), names);
                using var fs = File.Create(target);
                mp.Content.DecodeTo(fs);
                saved.Add(target);
            }
            else if (att is MessagePart inner)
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
        return new MailPage(TextToHtml.Page(msg.Subject ?? "E-mail", head + body), msg.Subject ?? "", FriendlyFrom(msg.From), date, saved);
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
                string fn = att.FileName ?? "attachment";
                string target = Converter.UniquePath(dir, Path.GetFileNameWithoutExtension(Converter.SafeName(fn)), Path.GetExtension(fn), names);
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
        return new MailPage(TextToHtml.Page(msg.Subject ?? "E-mail", head + body), msg.Subject ?? "", from, date, saved);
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
    internal static string CleanHtml(string html, Func<string, string?> cidToData)
    {
        var m = Regex.Match(html, @"<body[^>]*>(.*)</body>", RegexOptions.Singleline | RegexOptions.IgnoreCase);
        string styles = string.Concat(Regex.Matches(html, @"<style[^>]*>.*?</style>", RegexOptions.Singleline | RegexOptions.IgnoreCase).Select(x => x.Value));
        string body = m.Success ? m.Groups[1].Value : html;
        body = Regex.Replace(body, @"<script.*?</script>", "", RegexOptions.Singleline | RegexOptions.IgnoreCase);
        body = Regex.Replace(body, @"<(iframe|object|embed|link|meta|base)\b[^>]*>", "", RegexOptions.IgnoreCase);
        body = Regex.Replace(body, @"\son\w+\s*=\s*(""[^""]*""|'[^']*'|[^\s>]+)", "", RegexOptions.IgnoreCase);
        body = Regex.Replace(body, @"src\s*=\s*([""'])cid:([^""']+)\1", x =>
            cidToData(x.Groups[2].Value) is { } data ? $"src=\"{data}\"" : "src=\"\"", RegexOptions.IgnoreCase);
        body = Regex.Replace(body, @"(src|background)\s*=\s*([""'])\s*(https?:)?//[^""']*\2", "$1=\"\"", RegexOptions.IgnoreCase);
        body = Regex.Replace(body, @"url\(\s*['""]?(https?:)?//[^)]*\)", "none", RegexOptions.IgnoreCase);
        return styles + body;
    }
}
