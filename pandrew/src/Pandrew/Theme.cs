using System.Drawing.Drawing2D;
using System.Drawing.Text;

namespace Pandrew;

/// <summary>Colours and type, after the hard-bop album covers of the 1950s and 60s (an original design).</summary>
internal static class Theme
{
    public static readonly Color Blue = Color.FromArgb(27, 63, 139);
    public static readonly Color DeepBlue = Color.FromArgb(16, 36, 84);
    public static readonly Color Ink = Color.FromArgb(22, 22, 26);
    public static readonly Color Paper = Color.FromArgb(242, 238, 227);
    public static readonly Color PaperDark = Color.FromArgb(226, 220, 204);
    public static readonly Color Amber = Color.FromArgb(242, 169, 0);
    public static readonly Color Orange = Color.FromArgb(232, 96, 28);
    public static readonly Color Muted = Color.FromArgb(110, 106, 96);
    public static readonly Color Lamp = Color.FromArgb(255, 176, 64);

    private static readonly InstalledFontCollection Installed = new();

    private static string Pick(params string[] names)
    {
        foreach (var n in names)
            if (Installed.Families.Any(f => f.Name.Equals(n, StringComparison.OrdinalIgnoreCase))) return n;
        return SystemFonts.DefaultFont.FontFamily.Name;
    }

    public static readonly string Display = Pick("Segoe UI Black", "Arial Black", "Impact", "Segoe UI");
    public static readonly string Text = Pick("Segoe UI", "Tahoma", "Arial");
    public static readonly string Semibold = Pick("Segoe UI Semibold", "Segoe UI", "Arial");

    public static Font DisplayFont(float pt) => new(Display, pt, FontStyle.Regular, GraphicsUnit.Point);
    public static Font TextFont(float pt, FontStyle style = FontStyle.Regular) => new(Text, pt, style, GraphicsUnit.Point);
    public static Font SemiFont(float pt) => new(Semibold, pt, FontStyle.Regular, GraphicsUnit.Point);

    public static void HighQuality(Graphics g)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
    }

    public static GraphicsPath Rounded(RectangleF r, float radius)
    {
        var p = new GraphicsPath();
        float d = Math.Min(radius * 2, Math.Min(r.Width, r.Height));
        if (d <= 0) { p.AddRectangle(r); return p; }
        p.AddArc(r.X, r.Y, d, d, 180, 90);
        p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    public static Icon? AppIcon()
    {
        using var s = typeof(Theme).Assembly.GetManifestResourceStream("pandrew.ico");
        return s is null ? null : new Icon(s);
    }
}

/// <summary>A flat, album-cover style button.</summary>
internal sealed class FlatButton : Button
{
    public FlatButton(string text, Color back, Color fore, float pt = 9.5f, bool bold = false)
    {
        Text = text;
        FlatStyle = FlatStyle.Flat;
        FlatAppearance.BorderSize = 0;
        BackColor = back;
        ForeColor = fore;
        Font = bold ? Theme.DisplayFont(pt) : Theme.SemiFont(pt);
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(10, 4, 10, 4);
        Margin = new Padding(0, 0, 6, 0);
        Cursor = Cursors.Hand;
        UseVisualStyleBackColor = false;
        FlatAppearance.MouseOverBackColor = ControlPaint.Light(back, 0.25f);
        FlatAppearance.MouseDownBackColor = ControlPaint.Dark(back, 0.05f);
    }
}
