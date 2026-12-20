using System.Drawing.Drawing2D;

namespace Pandrew;

/// <summary>The album-cover header.</summary>
internal sealed class Header : Control
{
    public event Action? LinerNotesClicked;
    private RectangleF _notes;

    public Header()
    {
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        Cursor = Cursors.Default;
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        Cursor = _notes.Contains(e.Location) ? Cursors.Hand : Cursors.Default;
        base.OnMouseMove(e);
    }

    protected override void OnMouseClick(MouseEventArgs e)
    {
        if (_notes.Contains(e.Location)) LinerNotesClicked?.Invoke();
        base.OnMouseClick(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        Theme.HighQuality(g);
        int w = ClientSize.Width, h = ClientSize.Height;
        float k = DeviceDpi / 96f;
        g.Clear(Theme.Blue);

        // Big title, set tight and overlapping a black band, cover-style.
        float band = 26 * k;
        using (var black = new SolidBrush(Theme.Ink)) g.FillRectangle(black, 0, h - band, w, band);
        using (var amber = new SolidBrush(Theme.Amber)) g.FillRectangle(amber, 0, h - band - 4 * k, w, 4 * k);

        using var title = Theme.DisplayFont(40);
        using var white = new SolidBrush(Color.White);
        using var shadow = new SolidBrush(Color.FromArgb(60, 0, 0, 0));
        var sz = g.MeasureString("PANDREW", title);
        float tx = 18 * k, ty = h - band - 4 * k - sz.Height * 0.86f;
        g.DrawString("PANDREW", title, shadow, tx + 4 * k, ty + 4 * k);
        g.DrawString("PANDREW", title, white, tx, ty);

        // "ALL → PDF" in amber to the right of the title.
        using var sub = Theme.DisplayFont(15);
        using var amberText = new SolidBrush(Theme.Amber);
        g.DrawString("ALL → PDF", sub, amberText, tx + sz.Width + 6 * k, ty + sz.Height * 0.42f);

        // Tagline in the band.
        using var tag = Theme.SemiFont(8.5f);
        using var cream = new SolidBrush(Color.FromArgb(240, 232, 214));
        g.DrawString("THE PANDREW TRIO   ·   VOLUME TWO   ·   HOT CHICKS UNDER THE HEAT LAMP   ·   SEARCHABLE, SMALL, SMARTLY NAMED", tag, cream, 20 * k, h - band + 5 * k);

        // Liner notes "button" at the right.
        using var notesFont = Theme.SemiFont(9);
        string notes = "LINER NOTES  ›";
        var ns = g.MeasureString(notes, notesFont);
        _notes = new RectangleF(w - ns.Width - 26 * k, 14 * k, ns.Width + 14 * k, ns.Height + 8 * k);
        using (var p = Theme.Rounded(_notes, 4 * k))
        using (var pen = new Pen(Color.FromArgb(200, 255, 255, 255), 1.2f * k))
            g.DrawPath(pen, p);
        g.DrawString(notes, notesFont, white, _notes.X + 7 * k, _notes.Y + 4 * k);

        // Decorative circles, top right.
        using var ring = new Pen(Color.FromArgb(70, 255, 255, 255), 10 * k);
        g.DrawEllipse(ring, w - 300 * k, -120 * k, 220 * k, 220 * k);
        using var dot = new SolidBrush(Theme.Orange);
        g.FillEllipse(dot, w - 128 * k, h - band - 34 * k, 22 * k, 22 * k);
    }
}

/// <summary>Shows the selected photo on paper, or the drop target when the list is empty.</summary>
internal sealed class PreviewView : Control
{
    private static readonly StringFormat Centered = new() { Alignment = StringAlignment.Center };
    private static readonly StringFormat CenteredEllipsis = new() { Alignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter };
    private Bitmap? _image;
    private string _caption = "";
    private string? _message;

    public PreviewView()
    {
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        BackColor = Theme.Paper;
    }

    public bool Empty { get; set; } = true;

    public void Show(Bitmap? image, string caption, string? message = null)
    {
        _image?.Dispose();
        _image = image;
        _caption = caption;
        _message = message;
        Invalidate();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        Theme.HighQuality(g);
        g.Clear(Theme.Paper);
        float k = DeviceDpi / 96f;
        int w = ClientSize.Width, h = ClientSize.Height;

        if (Empty)
        {
            var box = new RectangleF(30 * k, 30 * k, w - 60 * k, h - 60 * k);
            using var path = Theme.Rounded(box, 18 * k);
            using var pen = new Pen(Color.FromArgb(150, Theme.Blue), 2.5f * k) { DashStyle = DashStyle.Dash };
            g.DrawPath(pen, path);
            using var big = Theme.DisplayFont(22);
            using var small = Theme.TextFont(10.5f);
            using var blue = new SolidBrush(Theme.Blue);
            using var muted = new SolidBrush(Theme.Muted);
            var fmt = Centered;
            g.DrawString("DROP ANYTHING HERE", big, blue, new RectangleF(box.X, box.Y + box.Height * 0.36f, box.Width, 60 * k), fmt);
            g.DrawString("Photos (HEIC, JPEG, PNG, TIFF…), scans, PDFs, Word, Excel, PowerPoint, web pages, text, Markdown and e-mails.\n" +
                         "Out comes one small PDF you can search – named after what it says.",
                small, muted, new RectangleF(box.X + 20 * k, box.Y + box.Height * 0.36f + 52 * k, box.Width - 40 * k, 80 * k), fmt);
            return;
        }

        if (_image is null)
        {
            using var f = Theme.TextFont(11);
            using var muted = new SolidBrush(Theme.Muted);
            g.DrawString(_message ?? "Loading…", f, muted, 24 * k, 24 * k);
            return;
        }

        float pad = 28 * k, capH = 28 * k;
        float s = Math.Min((w - 2 * pad) / _image.Width, (h - 2 * pad - capH) / _image.Height);
        s = Math.Min(s, 2f);
        float dw = _image.Width * s, dh = _image.Height * s;
        float x = (w - dw) / 2, y = (h - capH - dh) / 2;
        // Soft shadow, then a white mount like a print.
        for (int i = 6; i >= 1; i--)
        {
            using var sh = new SolidBrush(Color.FromArgb(10, 0, 0, 0));
            g.FillRectangle(sh, x - 6 * k + i * k, y - 6 * k + i * 2 * k, dw + 12 * k, dh + 12 * k);
        }
        g.FillRectangle(Brushes.White, x - 6 * k, y - 6 * k, dw + 12 * k, dh + 12 * k);
        g.DrawImage(_image, x, y, dw, dh);
        using var cf = Theme.SemiFont(9.5f);
        using var ink = new SolidBrush(Theme.Ink);
        var fmt2 = CenteredEllipsis;
        g.DrawString(_caption, cf, ink, new RectangleF(0, h - capH - 4 * k, w, capH), fmt2);
    }
}

/// <summary>The "Now playing" card for the Pandrew Trio.</summary>
internal sealed class NowPlaying : Control
{
    private static readonly StringFormat OneLine = new() { Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap };
    public string Tune { get; set; } = "The Pandrew Trio";
    public string Section { get; set; } = "Press play";
    public string Detail { get; set; } = "piano · bass · drums · all synthesised live";
    public bool Playing { get; set; }

    public NowPlaying()
    {
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        BackColor = Theme.Ink;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        Theme.HighQuality(g);
        float k = DeviceDpi / 96f;
        g.Clear(Theme.Ink);
        // A little record label.
        float r = 26 * k, cx = 14 * k + r, cy = 14 * k + r;
        using (var vinyl = new SolidBrush(Color.FromArgb(10, 10, 12))) g.FillEllipse(vinyl, cx - r, cy - r, 2 * r, 2 * r);
        using (var groove = new Pen(Color.FromArgb(50, 255, 255, 255), 1))
            for (float gr = r * 0.55f; gr < r; gr += 3 * k) g.DrawEllipse(groove, cx - gr, cy - gr, 2 * gr, 2 * gr);
        using (var label = new SolidBrush(Theme.Blue)) g.FillEllipse(label, cx - r * 0.45f, cy - r * 0.45f, r * 0.9f, r * 0.9f);
        using (var hole = new SolidBrush(Theme.Amber)) g.FillEllipse(hole, cx - 2.5f * k, cy - 2.5f * k, 5 * k, 5 * k);
        if (Playing)
        {
            double a = Environment.TickCount64 / 1000.0 * 3.5;
            using var shine = new Pen(Color.FromArgb(110, 255, 255, 255), 2 * k);
            g.DrawArc(shine, cx - r * 0.8f, cy - r * 0.8f, r * 1.6f, r * 1.6f, (float)(a * 57.3 % 360), 40);
        }
        float tx = cx + r + 12 * k;
        using var small = Theme.SemiFont(7.5f);
        using var tune = Theme.DisplayFont(13);
        using var sec = Theme.TextFont(9);
        using var amber = new SolidBrush(Theme.Amber);
        using var white = new SolidBrush(Color.White);
        using var grey = new SolidBrush(Color.FromArgb(170, 170, 170));
        g.DrawString(Playing ? "NOW PLAYING" : "THE PANDREW TRIO", small, amber, tx, 10 * k);
        g.DrawString(Tune, tune, white, new RectangleF(tx, 22 * k, ClientSize.Width - tx - 8 * k, 26 * k), OneLine);
        g.DrawString(Section, sec, white, tx, 46 * k);
        g.DrawString(Detail, small, grey, tx, 62 * k);
    }
}
