using System.Globalization;
using System.Text.RegularExpressions;
using Pandrew.Core.Documents;

namespace Pandrew.Core.Naming;

/// <summary>What the offline namer found, and the name it proposes.</summary>
public sealed record NameSuggestion(string Name, DateTime? Date, string? Kind, string? From, string? Subject);

/// <summary>
/// Proposes a file name from a document's own words, without the internet:
/// “2024-03-12 Invoice – Thames Water”. English, German and French documents.
/// </summary>
public static class DocumentNamer
{
    private static readonly (string Kind, string[] Words)[] Kinds =
    {
        ("Credit note", new[] { "credit note", "gutschrift", "avoir", "note de crédit" }),
        ("Reminder", new[] { "payment reminder", "final reminder", "mahnung", "zahlungserinnerung", "relance", "rappel de paiement", "overdue" }),
        ("Invoice", new[] { "invoice", "tax invoice", "rechnung", "facture", "invoice number", "rechnungsnummer", "bill to" }),
        ("Receipt", new[] { "receipt", "quittung", "kassenbon", "kassenbeleg", "beleg", "reçu", "ticket de caisse", "thank you for your purchase", "paid by", "change due" }),
        ("Quote", new[] { "quotation", "quote", "angebot", "kostenvoranschlag", "devis", "estimate" }),
        ("Order confirmation", new[] { "order confirmation", "auftragsbestätigung", "bestellbestätigung", "confirmation de commande", "your order" }),
        ("Delivery note", new[] { "delivery note", "packing slip", "lieferschein", "bon de livraison" }),
        ("Booking confirmation", new[] { "booking confirmation", "reservation", "buchungsbestätigung", "réservation", "itinerary", "check-in" }),
        ("Ticket", new[] { "boarding pass", "e-ticket", "fahrkarte", "ticket", "billet", "carte d'embarquement" }),
        ("Payslip", new[] { "payslip", "pay slip", "salary statement", "gehaltsabrechnung", "lohnabrechnung", "entgeltabrechnung", "fiche de paie", "bulletin de salaire", "net pay" }),
        ("Bank statement", new[] { "bank statement", "account statement", "kontoauszug", "relevé de compte", "relevé bancaire", "opening balance", "closing balance" }),
        ("Statement", new[] { "statement", "abrechnung", "relevé" }),
        ("Tax", new[] { "tax return", "tax assessment", "hmrc", "steuerbescheid", "einkommensteuer", "finanzamt", "avis d'imposition", "impôt", "self assessment" }),
        ("Insurance", new[] { "insurance", "policy number", "versicherung", "versicherungsschein", "police d'assurance", "assurance", "premium" }),
        ("Contract", new[] { "contract", "agreement", "terms and conditions", "vertrag", "vereinbarung", "contrat", "hereby agree", "signed by" }),
        ("Prescription", new[] { "prescription", "rezept", "ordonnance" }),
        ("Medical", new[] { "diagnosis", "patient", "befund", "arztbrief", "compte rendu médical" }),
        ("Certificate", new[] { "certificate", "certify", "zertifikat", "bescheinigung", "urkunde", "attestation", "certificat" }),
        ("CV", new[] { "curriculum vitae", "lebenslauf", "work experience", "berufserfahrung" }),
        ("Minutes", new[] { "minutes of", "meeting minutes", "protokoll", "procès-verbal", "attendees" }),
        ("Application", new[] { "application form", "antrag", "formulaire de demande", "demande de" }),
        ("Notice", new[] { "notice", "bescheid", "avis" }),
        ("Report", new[] { "report", "bericht", "rapport", "summary of findings" }),
        ("Letter", new[] { "dear ", "yours sincerely", "yours faithfully", "kind regards", "sehr geehrte", "mit freundlichen grüßen", "madame, monsieur", "cordialement", "veuillez agréer" }),
    };

    private static readonly string[] DateCues =
    {
        "invoice date", "date of issue", "issue date", "issued", "dated", "date:", "date", "rechnungsdatum", "datum", "ausstellungsdatum",
        "date de facture", "date d'émission", "le ",
    };

    private const string OrgSuffix =
        @"(?:Ltd\.?|Limited|PLC|plc|LLP|LLC|L\.L\.C\.|Inc\.?|Incorporated|Corp\.?|Corporation|Company|Co\.|GmbH(?: & Co\.? KG)?|AG|SE|KG|KGaA|OHG|e\.\s?V\.|UG|S\.?A\.?S?|SARL|S\.?à r\.?l\.?|B\.?V\.?|N\.?V\.?|Pty|Bank|Building Society|University|Universität|Université|Council|Trust|Group|Gruppe|Insurance|Versicherung|Stadtwerke|NHS)";

    public static NameSuggestion Suggest(DocumentInfo info, DateTime? now = null)
    {
        string text = Normalise(info.Text);
        string head = text.Length > 1500 ? text[..1500] : text;
        var today = now ?? DateTime.Now;

        if (!string.IsNullOrWhiteSpace(info.MailSubject) || !string.IsNullOrWhiteSpace(info.MailFrom))
        {
            DateTime? md = info.MailDate?.LocalDateTime.Date;
            string subj = Short(CleanSubject(info.MailSubject ?? ""), 60);
            string from = Short(info.MailFrom ?? "", 30);
            string mailName = Join(md, "E-mail", from, subj);
            return new NameSuggestion(Converter.SafeName(mailName), md, "E-mail", from, subj);
        }

        DateTime? date = FindDate(text, today);
        string? kind = FindKind(head, text, info.Title);
        string? org = FindOrganisation(head, info.Title);
        string? subject = FindSubject(head);
        string? title = Usable(info.Title, kind, org);

        if (kind is null && org is null)
        {
            // No recognised kind of document: a heading ("Session notes") or the file's own name says most.
            string? label = subject ?? title ?? (Meaningful(info.SourceName) ? info.SourceName : null);
            if (label is not null)
                return new NameSuggestion(Converter.SafeName(Join(date, Short(label, 60), null, null)), date, null, null, subject);
        }
        string? detail = org ?? subject ?? title;
        if (detail is null && kind is null)
        {
            // Nothing readable: keep the old name, but put the date in front so files sort by date.
            string stem = info.SourceName.Length > 0 ? info.SourceName : "Document";
            var d = date ?? (info.SourceDate == default ? null : info.SourceDate.Date);
            return new NameSuggestion(Converter.SafeName(Join(d, stem, null, null)), d, null, null, null);
        }
        string extra = org is not null && subject is not null && !Similar(subject, org) && kind is "Letter" or "Notice" or null ? subject : null!;
        string name = Join(date, kind ?? "Document", Short(detail ?? "", 50), extra is null ? null : Short(extra, 40));
        return new NameSuggestion(Converter.SafeName(name), date, kind, org, subject);
    }

    private static string Join(DateTime? date, string kind, string? detail, string? more)
    {
        var parts = new List<string>();
        string first = date is { } d ? $"{d:yyyy-MM-dd} {kind}" : kind;
        parts.Add(first);
        if (!string.IsNullOrWhiteSpace(detail)) parts.Add(detail.Trim());
        if (!string.IsNullOrWhiteSpace(more)) parts.Add(more.Trim());
        return string.Join(" – ", parts);
    }

    private static string Normalise(string s) => Regex.Replace(s.Replace('\u00A0', ' ').Replace("\r", ""), @"[ \t]+", " ");

    private static string Short(string s, int max)
    {
        s = s.Trim().Trim(',', ';', ':', '-', '–');
        if (s.Length <= max) return s;
        int cut = s.LastIndexOf(' ', max);
        return (cut > max / 2 ? s[..cut] : s[..max]).TrimEnd(',', ';', ':', '-', '–', ' ');
    }

    private static bool Similar(string a, string b) =>
        a.Contains(b, StringComparison.OrdinalIgnoreCase) || b.Contains(a, StringComparison.OrdinalIgnoreCase);

    private static string CleanSubject(string s) => Regex.Replace(s, @"^\s*((re|fw|fwd|aw|wg|tr)\s*:\s*)+", "", RegexOptions.IgnoreCase).Trim();

    // ---- dates ----

    private static readonly string[][] MonthNames =
    {
        new[] { "january", "jan", "januar", "jänner", "janvier", "janv" },
        new[] { "february", "feb", "februar", "février", "fevrier", "févr" },
        new[] { "march", "mar", "märz", "maerz", "mars" },
        new[] { "april", "apr", "avril", "avr" },
        new[] { "may", "mai" },
        new[] { "june", "jun", "juni", "juin" },
        new[] { "july", "jul", "juli", "juillet", "juil" },
        new[] { "august", "aug", "août", "aout" },
        new[] { "september", "sep", "sept", "septembre" },
        new[] { "october", "oct", "oktober", "okt", "octobre" },
        new[] { "november", "nov", "novembre" },
        new[] { "december", "dec", "dezember", "dez", "décembre", "decembre", "déc" },
    };

    private static readonly string MonthAlt = string.Join("|", MonthNames.SelectMany(m => m).OrderByDescending(m => m.Length).Select(Regex.Escape));

    private static int? Month(string name)
    {
        name = name.ToLowerInvariant().TrimEnd('.');
        for (int i = 0; i < 12; i++) if (MonthNames[i].Contains(name)) return i + 1;
        return null;
    }

    internal static DateTime? FindDate(string text, DateTime today)
    {
        var found = new List<(DateTime Date, int Pos, int Score)>();
        void Add(int y, int m, int d, int pos)
        {
            if (y < 100) y += y > (today.Year % 100) + 1 ? 1900 : 2000;
            if (y < 1950 || m < 1 || m > 12 || d < 1 || d > DateTime.DaysInMonth(y, m)) return;
            var dt = new DateTime(y, m, d);
            if (dt > today.AddYears(1)) return;
            int score = 0;
            string before = text[Math.Max(0, pos - 30)..pos].ToLowerInvariant();
            if (DateCues.Any(c => before.Contains(c))) score += 3;
            if (Regex.IsMatch(before, @"(due|fällig|échéance|valid until|gültig bis|expires|period|zeitraum|from|von|du|birth|geburt|naissance)\b")) score -= 2;
            if (pos < 600) score += 1;
            found.Add((dt, pos, score));
        }

        foreach (Match m in Regex.Matches(text, @"\b(\d{4})[-./](\d{1,2})[-./](\d{1,2})\b"))
            Add(int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value), int.Parse(m.Groups[3].Value), m.Index);
        foreach (Match m in Regex.Matches(text, @"\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b(?![./-]\d)"))
        {
            int a = int.Parse(m.Groups[1].Value), b = int.Parse(m.Groups[2].Value), y = int.Parse(m.Groups[3].Value);
            // Day first (Britain, Europe) unless that is impossible; "/" with a day over 12 in second place is American.
            if (b > 12 && a <= 12) Add(y, a, b, m.Index); else Add(y, b, a, m.Index);
        }
        foreach (Match m in Regex.Matches(text, $@"\b(\d{{1,2}})(?:st|nd|rd|th|er|\.)?\s+(?:of\s+)?({MonthAlt})\.?,?\s+(\d{{4}})\b", RegexOptions.IgnoreCase))
            if (Month(m.Groups[2].Value) is int mo) Add(int.Parse(m.Groups[3].Value), mo, int.Parse(m.Groups[1].Value), m.Index);
        foreach (Match m in Regex.Matches(text, $@"\b({MonthAlt})\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?,?\s+(\d{{4}})\b", RegexOptions.IgnoreCase))
            if (Month(m.Groups[1].Value) is int mo) Add(int.Parse(m.Groups[3].Value), mo, int.Parse(m.Groups[2].Value), m.Index);

        if (found.Count == 0) return null;
        return found.OrderByDescending(f => f.Score).ThenBy(f => f.Pos).First().Date;
    }

    // ---- kind ----

    internal static string? FindKind(string head, string all, string? title)
    {
        string h = head.ToLowerInvariant(), a = all.ToLowerInvariant(), t = (title ?? "").ToLowerInvariant();
        string? best = null;
        double bestScore = 0;
        foreach (var (kind, words) in Kinds)
        {
            double score = 0;
            foreach (var w in words)
            {
                var rx = new Regex(@"(?<![\p{L}])" + Regex.Escape(w.Trim()) + (w.EndsWith(' ') ? "" : @"(?![\p{L}])"));
                if (t.Length > 0 && rx.IsMatch(t)) score += 6;
                score += Math.Min(3, rx.Matches(h).Count) * 2;
                score += Math.Min(5, rx.Matches(a).Count) * 0.5;
            }
            if (kind is "Letter" or "Notice" or "Statement" or "Report") score *= 0.6; // weak words, used everywhere
            if (score > bestScore) { bestScore = score; best = kind; }
        }
        return bestScore >= 2 ? best : null;
    }

    // ---- who it is from ----

    internal static string? FindOrganisation(string head, string? title)
    {
        var lines = head.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var rx = new Regex($@"((?:[\p{{Lu}}0-9][\p{{L}}0-9&'’.-]*\s+){{0,4}}{OrgSuffix})(?![\p{{L}}])");
        foreach (var line in lines.Take(40))
        {
            var m = rx.Match(line);
            if (!m.Success) continue;
            string org = m.Groups[1].Value.Trim().Trim('.', ',');
            org = Regex.Replace(org, @"^(?:from|von|de|by|to|an|à|bill to|invoice to)\s+", "", RegexOptions.IgnoreCase);
            if (org.Length >= 4 && org.Any(char.IsLetter) && !Regex.IsMatch(org, @"^(?:the\s+)?(?:Company|Bank|Group|Trust|Council)$", RegexOptions.IgnoreCase))
                return Short(org, 45);
        }
        // A web or e-mail address names the sender well: billing@thameswater.co.uk → Thameswater.
        var dm = Regex.Match(head, @"(?:@|www\.|https?://)(?:[a-z0-9-]+\.)*?([a-z0-9-]{3,})\.(?:co\.uk|com|de|fr|org|net|uk|eu|ch|at|be|nl|io|gov\.uk|ac\.uk|org\.uk)\b", RegexOptions.IgnoreCase);
        if (dm.Success)
        {
            string d = dm.Groups[1].Value;
            if (!new[] { "gmail", "googlemail", "outlook", "hotmail", "yahoo", "icloud", "gmx", "web", "mail", "email", "orange", "free", "live", "aol", "btinternet" }.Contains(d.ToLowerInvariant()))
                return CultureInfo.InvariantCulture.TextInfo.ToTitleCase(d.Replace('-', ' '));
        }
        return null;
    }

    private static string? FindSubject(string head)
    {
        var m = Regex.Match(head, @"(?im)^\s*(?:subject|re|betreff|betr\.|objet|concerne)\s*:\s*(.{4,80})$");
        return m.Success ? Short(m.Groups[1].Value, 60) : null;
    }

    /// <summary>False for names a camera or scanner made up: IMG_1234, Scan 3, Document1, 20240301_101112.</summary>
    internal static bool Meaningful(string stem)
    {
        string rest = Regex.Replace(Regex.Replace(stem.ToLowerInvariant(), @"[^\p{L}]+", " "),
            @"\b(img|dsc|dscn|dcim|pxl|photo|image|scan|scanned|document|doc|untitled|unbenannt|sans titre|file|new|neu|page|screenshot|bildschirmfoto|capture|whatsapp|wp|mvimg|at|um|copy|kopie|p)\b", " ");
        rest = Regex.Replace(rest, @"[^\p{L}]", "");
        return rest.Length >= 3;
    }

    private static string? Usable(string? title, string? kind, string? org)
    {
        if (string.IsNullOrWhiteSpace(title)) return null;
        string t = Regex.Replace(title, @"\s+", " ").Trim();
        // A heading is short words, not a table row of numbers or a whole sentence.
        int sentenceEnd = t.IndexOfAny(new[] { '.', '!', '?' });
        if (sentenceEnd > 8) t = t[..sentenceEnd];
        var words = t.Split(' ');
        if (words.Length > 8 || words.Count(w => w.Any(char.IsDigit)) * 3 > words.Length) return null;
        if (t.Length < 3 || t.Count(char.IsLetter) < 3) return null;
        if (kind is not null && t.Equals(kind, StringComparison.OrdinalIgnoreCase)) return null;
        if (org is not null && Similar(t, org)) return null;
        if (Kinds.Any(k => k.Words.Any(w => t.Equals(w.Trim(), StringComparison.OrdinalIgnoreCase)))) return null;
        return Short(t, 50);
    }
}
