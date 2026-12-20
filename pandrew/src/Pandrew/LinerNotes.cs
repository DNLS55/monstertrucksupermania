namespace Pandrew;

/// <summary>The back of the album: what Pandrew is, how to use it, and credits.</summary>
internal sealed class LinerNotes : Form
{
    public LinerNotes()
    {
        Text = "Pandrew – liner notes";
        Icon = Theme.AppIcon();
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96, 96);
        Size = new Size(640, 640);
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        BackColor = Theme.Paper;

        var top = new Label
        {
            Dock = DockStyle.Top, Height = 74, BackColor = Theme.Blue, ForeColor = Color.White,
            Text = "  PANDREW · VOL. 2", Font = Theme.DisplayFont(24), TextAlign = ContentAlignment.MiddleLeft,
        };
        var text = new RichTextBox
        {
            Dock = DockStyle.Fill, ReadOnly = true, BorderStyle = BorderStyle.None, BackColor = Theme.Paper,
            Font = Theme.TextFont(10), DetectUrls = false, ScrollBars = RichTextBoxScrollBars.Vertical,
        };
        var host = new Panel { Dock = DockStyle.Fill, Padding = new Padding(22, 16, 16, 10) };
        host.Controls.Add(text);
        var ok = new FlatButton("Close", Theme.Ink, Color.White) { Dock = DockStyle.Bottom, AutoSize = false, Height = 40 };
        ok.Click += (_, _) => Close();
        Controls.Add(host);
        Controls.Add(ok);
        Controls.Add(top);

        void H(string s) { text.SelectionFont = Theme.DisplayFont(11); text.SelectionColor = Theme.Blue; text.AppendText(s + "\n"); }
        void P(string s) { text.SelectionFont = Theme.TextFont(10); text.SelectionColor = Theme.Ink; text.AppendText(s + "\n\n"); }

        H("WHAT IT DOES");
        P("Pandrew turns anything into a small PDF you can search: iPhone photos (HEIC), JPEG, PNG, multi-page TIFF scans, PDFs, " +
          "Word, Excel and PowerPoint files, web pages, text and Markdown, and e-mails (.eml and Outlook .msg, attachments included). " +
          "Drop them in, put them in order, rotate any picture that needs it, and press MAKE PDF.");
        H("SEARCHABLE AND SMALL");
        P("“Searchable (OCR)” reads the words in photos and scanned pages with the text recognition built into Windows and lays " +
          "them invisibly over the picture, so you can search, select and copy. Pages without real colour are stored in greyscale " +
          "with the paper whitened, as a scanner would – a full page is typically 50–150 KB. PDFs that already have text keep it as it is.");
        H("NAMED FROM ITS CONTENTS");
        P("With “Name from contents” Pandrew proposes a name such as “2024-03-12 Invoice – Thames Water”, from the document’s own date, " +
          "kind and sender (English, German and French), without the internet. If Claude Code or the Codex CLI is installed and signed in " +
          "on this computer, Pandrew also asks Claude and ChatGPT – using your own subscription sign-in, never API keys – and you pick. " +
          "Office files are converted with Microsoft Office if you have it, otherwise with LibreOffice; web pages and e-mails with Edge.");
        H("THE PANDREW TRIO");
        P("Piano, upright bass and drums – none of it recorded. Your computer plays every note live: a walking bass line, " +
          "a ride cymbal and hi-hat, left-hand comping and a right-hand solo improvised afresh each chorus, so you never hear " +
          "the same take twice. The book: “Pandrew’s Groove” (a minor blues), “Andrew’s Mood” and “Drew Lightly”, all original to Pandrew, " +
          "in the spirit of late-1950s hard bop. Ctrl+M starts and stops the band.");
        H("HOT CHICKS");
        P("Baby chicks under a heat lamp, drawn live. They dance on the beat, peck, hop and cheer when your PDF is ready. " +
          "Prefer your own pictures? “My slideshow…” shows a folder of yours instead.");
        H("KEYS");
        P("Ctrl+O add files · Ctrl+↑/↓ move · Ctrl+R rotate · Delete remove · Ctrl+Enter make the PDF · Ctrl+M music.");
        H("CREDITS");
        P("Design, code, artwork and music: original to Pandrew. Built with .NET and Windows Forms (MIT), Magick.NET (Apache 2.0) " +
          "with ImageMagick (ImageMagick licence), libheif and libde265 (LGPL 3.0) for HEIC decoding, PdfPig (Apache 2.0) for reading PDFs, " +
          "MimeKit and MsgReader (MIT) for e-mails, and NAudio (MIT) for sound. " +
          "Full notices are in THIRD_PARTY_NOTICES.txt next to the app.");
        text.SelectionStart = 0;
    }
}
