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
            Text = "  PANDREW · VOL. 1", Font = Theme.DisplayFont(24), TextAlign = ContentAlignment.MiddleLeft,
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
        P("Pandrew turns iPhone photos (HEIC/HEIF) into PDFs on your own computer – nothing is uploaded anywhere. " +
          "Drop photos or folders in, put them in order, rotate any that need it, and press MAKE PDF. " +
          "Choose one PDF with every photo, or one PDF per photo; A4, Letter or photo-shaped pages; and a quality level. " +
          "JPEG, PNG, WebP, AVIF and TIFF work too.");
        H("THE PANDREW TRIO");
        P("Piano, upright bass and drums – none of it recorded. Your computer plays every note live: a walking bass line, " +
          "a ride cymbal and hi-hat, left-hand comping and a right-hand solo improvised afresh each chorus, so you never hear " +
          "the same take twice. The book: “Pandrew’s Groove” (a minor blues), “Andrew’s Mood” and “Drew Lightly”, all original to Pandrew, " +
          "in the spirit of late-1950s hard bop. Ctrl+M starts and stops the band.");
        H("HOT CHICKS");
        P("Baby chicks under a heat lamp, drawn live. They dance on the beat, peck, hop and cheer when your PDF is ready. " +
          "Prefer your own pictures? “My slideshow…” shows a folder of yours instead.");
        H("KEYS");
        P("Ctrl+O add photos · Ctrl+↑/↓ move · Ctrl+R rotate · Delete remove · Ctrl+Enter make the PDF · Ctrl+M music.");
        H("CREDITS");
        P("Design, code, artwork and music: original to Pandrew. Built with .NET and Windows Forms (MIT), Magick.NET (Apache 2.0) " +
          "with ImageMagick (ImageMagick licence), libheif and libde265 (LGPL 3.0) for HEIC decoding, and NAudio (MIT) for sound. " +
          "Full notices are in THIRD_PARTY_NOTICES.txt next to the app.");
        text.SelectionStart = 0;
    }
}
