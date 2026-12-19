using System.Diagnostics;
using System.Drawing.Drawing2D;
using Pandrew.Core;

namespace Pandrew;

/// <summary>
/// "Hot chicks": baby chicks keeping warm under a heat lamp, drawn live. They dance on the beat when
/// the trio plays, cheep, peck, hop, and celebrate finished PDFs. Can switch to a slideshow of the
/// user's own pictures.
/// </summary>
internal sealed class ChickScene : Control
{
    private enum Act { Idle, Walk, Peck, Hop }
    private enum Wear { None, Shades, Hat, BowTie, Beret }

    private sealed class Chick
    {
        public float X, TargetX, Size;
        public int Facing = 1;
        public Act Act;
        public float ActT, ActLen;
        public Wear Wear;
        public float NextBlink, BlinkT = -1;
        public string? Bubble;
        public float BubbleT;
        public float DancePhase;
        public float Hop;
    }

    private sealed class Floater { public float X, Y, Vx, Vy, Life, Spin, Angle; public string Glyph = "♪"; public Color Color; public float Size; }

    private static readonly string[] Chatter =
    {
        "cheep!", "peep peep", "HEIC!", "P-D-F!", "so warm", "doo-bee-doo", "bop!", "go, Andrew!",
        "swingin’", "Pandrew!", "one more chorus!", "dig that bass", "tweet tweet", "nice lamp",
    };
    private static readonly string[] BusyChatter = { "pecking pixels…", "working!", "HEIC → PDF", "cheep… cheep…", "nearly…" };
    private static readonly string[] DoneChatter = { "PDF done!", "hooray!", "cheep cheep!", "fresh PDF!", "nice one!" };

    private readonly System.Windows.Forms.Timer _timer = new() { Interval = 33 };
    private readonly Stopwatch _clock = Stopwatch.StartNew();
    private readonly Random _rng = new(7);
    private readonly List<Chick> _chicks = new();
    private readonly List<Floater> _floaters = new();
    private readonly List<(float X, float Y, float Len, float Angle, Color C)> _straw = new();
    private double _last;
    private float _heat = 0.75f, _heatTarget = 0.75f;
    private bool _busy;
    private float _noteTimer;

    // Slideshow
    private readonly List<string> _slides = new();
    private int _slideIndex = -1;
    private Bitmap? _slideCur, _slidePrev;
    private double _slideStart;
    private bool _loadingSlide;
    private string _slideCaption = "";

    public Func<(double Seconds, int Bpm)>? BeatClock { get; set; }
    public bool MusicPlaying { get; set; }
    public bool Slideshow { get; private set; }

    public ChickScene()
    {
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        BackColor = Color.FromArgb(30, 20, 14);
        var wears = new[] { Wear.Shades, Wear.None, Wear.Hat, Wear.None, Wear.BowTie, Wear.Beret };
        float[] xs = { 0.12f, 0.3f, 0.47f, 0.63f, 0.8f, 0.4f };
        for (int i = 0; i < 6; i++)
        {
            _chicks.Add(new Chick
            {
                X = xs[i], TargetX = xs[i], Size = 0.85f + (float)_rng.NextDouble() * 0.3f,
                Facing = _rng.Next(2) == 0 ? -1 : 1, Wear = wears[i], NextBlink = 1 + (float)_rng.NextDouble() * 4,
                DancePhase = i % 3 == 1 ? 1 : 0,
            });
        }
        for (int i = 0; i < 160; i++)
        {
            int t = _rng.Next(3);
            var c = t switch { 0 => Color.FromArgb(214, 178, 96), 1 => Color.FromArgb(186, 146, 70), _ => Color.FromArgb(236, 206, 128) };
            _straw.Add(((float)_rng.NextDouble(), (float)_rng.NextDouble(), 0.02f + (float)_rng.NextDouble() * 0.05f, (float)(_rng.NextDouble() * 60 - 30), c));
        }
        _timer.Tick += (_, _) => Step();
        _timer.Start();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { _timer.Dispose(); _slideCur?.Dispose(); _slidePrev?.Dispose(); }
        base.Dispose(disposing);
    }

    public void SetBusy(bool busy)
    {
        _busy = busy;
        _heatTarget = busy ? 1f : 0.75f;
        if (busy) Say(BusyChatter);
    }

    public void Celebrate()
    {
        foreach (var c in _chicks) { c.Act = Act.Hop; c.ActT = 0; c.ActLen = 0.6f; }
        Say(DoneChatter, 3);
        for (int i = 0; i < 40; i++)
        {
            _floaters.Add(new Floater
            {
                X = 0.5f + (float)(_rng.NextDouble() - 0.5) * 0.3f, Y = 0.55f,
                Vx = (float)(_rng.NextDouble() - 0.5) * 0.6f, Vy = -0.4f - (float)_rng.NextDouble() * 0.5f,
                Life = 2.5f, Glyph = "●", Size = 5 + (float)_rng.NextDouble() * 5,
                Color = _rng.Next(5) switch { 0 => Theme.Amber, 1 => Theme.Orange, 2 => Color.FromArgb(90, 140, 255), 3 => Color.FromArgb(255, 240, 170), _ => Color.White },
                Spin = (float)(_rng.NextDouble() - 0.5) * 720,
            });
        }
    }

    private void Say(string[] lines, int count = 1)
    {
        foreach (var c in _chicks.OrderBy(_ => _rng.Next()).Take(count))
        {
            c.Bubble = lines[_rng.Next(lines.Length)];
            c.BubbleT = 2.4f;
        }
    }

    // ───────────── slideshow ─────────────

    public void ShowChicks()
    {
        Slideshow = false;
        Invalidate();
    }

    public int ShowSlideshow(string folder)
    {
        _slides.Clear();
        try
        {
            _slides.AddRange(Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories)
                .Where(Imaging.LooksSupported).OrderBy(_ => _rng.Next()).Take(500));
        }
        catch { }
        Slideshow = _slides.Count > 0;
        _slideIndex = -1;
        if (Slideshow) NextSlide();
        Invalidate();
        return _slides.Count;
    }

    private void NextSlide()
    {
        if (_loadingSlide || _slides.Count == 0) return;
        _loadingSlide = true;
        _slideIndex = (_slideIndex + 1) % _slides.Count;
        string path = _slides[_slideIndex];
        Task.Run(() =>
        {
            try
            {
                var p = Imaging.Preview(path, 1600);
                using var ms = new MemoryStream(p.Jpeg);
                return new Bitmap(ms);
            }
            catch { return null; }
        }).ContinueWith(t =>
        {
            if (IsDisposed) return;
            BeginInvoke(() =>
            {
                _loadingSlide = false;
                if (t.Result is null) { _slideStart = _clock.Elapsed.TotalSeconds - 6; return; }
                _slidePrev?.Dispose();
                _slidePrev = _slideCur;
                _slideCur = t.Result;
                _slideStart = _clock.Elapsed.TotalSeconds;
                _slideCaption = Path.GetFileName(path);
            });
        });
    }

    // ───────────── simulation ─────────────

    private void Step()
    {
        double now = _clock.Elapsed.TotalSeconds;
        float dt = (float)Math.Min(0.1, now - _last);
        _last = now;
        _heat += (_heatTarget - _heat) * Math.Min(1, dt * 2);

        if (Slideshow)
        {
            if (now - _slideStart > 7) NextSlide();
            Invalidate();
            return;
        }

        foreach (var c in _chicks)
        {
            c.ActT += dt;
            c.BubbleT -= dt;
            c.NextBlink -= dt;
            if (c.NextBlink < 0) { c.BlinkT = 0.14f; c.NextBlink = 2 + (float)_rng.NextDouble() * 5; }
            if (c.BlinkT >= 0) c.BlinkT -= dt;

            if (c.ActT >= c.ActLen && !(c.Act == Act.Walk && Math.Abs(c.X - c.TargetX) > 0.01f))
            {
                c.ActT = 0;
                double r = _rng.NextDouble();
                if (MusicPlaying && r < 0.45) { c.Act = Act.Idle; c.ActLen = 2 + (float)_rng.NextDouble() * 3; }
                else if (r < 0.3) { c.Act = Act.Idle; c.ActLen = 1 + (float)_rng.NextDouble() * 2.5f; }
                else if (r < 0.55)
                {
                    c.Act = Act.Walk; c.ActLen = 0.5f;
                    c.TargetX = Math.Clamp(c.X + (float)(_rng.NextDouble() - 0.5) * 0.35f, 0.1f, 0.9f);
                    c.Facing = c.TargetX > c.X ? 1 : -1;
                }
                else if (r < 0.8) { c.Act = Act.Peck; c.ActLen = 0.9f; }
                else { c.Act = Act.Hop; c.ActLen = 0.55f; }
                if (_rng.NextDouble() < 0.12) c.Facing = -c.Facing;
            }
            if (c.Act == Act.Walk)
            {
                float step = 0.12f * dt * Math.Sign(c.TargetX - c.X);
                if (Math.Abs(c.TargetX - c.X) < Math.Abs(step)) c.X = c.TargetX; else c.X += step;
            }
            c.Hop = c.Act == Act.Hop ? (float)Math.Sin(Math.PI * Math.Min(1, c.ActT / c.ActLen)) : 0;
        }

        if (_rng.NextDouble() < dt * (_busy ? 0.5 : 0.18)) Say(_busy ? BusyChatter : Chatter);

        if (MusicPlaying)
        {
            _noteTimer -= dt;
            if (_noteTimer < 0)
            {
                _noteTimer = 0.9f + (float)_rng.NextDouble();
                var c = _chicks[_rng.Next(_chicks.Count)];
                _floaters.Add(new Floater
                {
                    X = c.X, Y = 0.62f, Vx = (float)(_rng.NextDouble() - 0.5) * 0.05f, Vy = -0.09f, Life = 3.5f,
                    Glyph = _rng.Next(3) switch { 0 => "♪", 1 => "♫", _ => "♩" }, Size = 14 + (float)_rng.NextDouble() * 8,
                    Color = Color.FromArgb(255, 226, 150), Spin = (float)(_rng.NextDouble() - 0.5) * 30,
                });
            }
        }

        for (int i = _floaters.Count - 1; i >= 0; i--)
        {
            var f = _floaters[i];
            f.Life -= dt;
            f.X += f.Vx * dt; f.Y += f.Vy * dt;
            if (f.Glyph == "●") f.Vy += 0.9f * dt;
            f.Angle += f.Spin * dt;
            if (f.Life <= 0) _floaters.RemoveAt(i);
        }
        Invalidate();
    }

    private (float Bob, float Tilt) Dance(Chick c)
    {
        if (!MusicPlaying || BeatClock is null) return ((float)Math.Sin(_clock.Elapsed.TotalSeconds * 2 + c.X * 10) * 0.03f, 0);
        var (sec, bpm) = BeatClock();
        double beats = sec * bpm / 60.0 + c.DancePhase;
        float bob = (float)Math.Pow(Math.Abs(Math.Sin(Math.PI * beats)), 2) * 0.16f;
        float tilt = (float)Math.Sin(Math.PI * beats / 2) * 7;
        return (bob, tilt);
    }

    // ───────────── drawing ─────────────

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        Theme.HighQuality(g);
        if (Slideshow) { PaintSlideshow(g); return; }

        int w = ClientSize.Width, h = ClientSize.Height;
        if (w < 20 || h < 20) return;
        float ground = h * 0.80f;
        float flicker = 0.94f + 0.06f * (float)Math.Sin(_clock.Elapsed.TotalSeconds * 13) * (float)Math.Sin(_clock.Elapsed.TotalSeconds * 3.1);

        using (var bg = new LinearGradientBrush(new Rectangle(0, 0, w, h), Color.FromArgb(58, 34, 20), Color.FromArgb(18, 12, 8), 90f))
            g.FillRectangle(bg, 0, 0, w, h);

        // Warm wooden back wall planks.
        using (var plank = new Pen(Color.FromArgb(40, 0, 0, 0), 2))
            for (float y = h * 0.12f; y < ground; y += h * 0.09f) g.DrawLine(plank, 0, y, w, y);

        // Straw floor.
        using (var floor = new LinearGradientBrush(new RectangleF(0, ground - 1, w, h - ground + 1), Color.FromArgb(150, 110, 50), Color.FromArgb(96, 66, 30), 90f))
            g.FillRectangle(floor, 0, ground, w, h - ground);
        foreach (var s in _straw)
        {
            float x = s.X * w, y = ground + s.Y * (h - ground);
            float len = s.Len * w;
            double a = s.Angle * Math.PI / 180;
            using var p = new Pen(s.C, Math.Max(1.2f, w / 400f));
            g.DrawLine(p, x, y, x + (float)Math.Cos(a) * len, y + (float)Math.Sin(a) * len * 0.4f);
        }

        // Heat lamp glow.
        float lampX = w * 0.5f, lampY = h * 0.2f;
        float glowR = Math.Max(w, h) * 0.75f * _heat;
        using (var path = new GraphicsPath())
        {
            path.AddEllipse(lampX - glowR, lampY - glowR * 0.25f, glowR * 2, glowR * 1.7f);
            using var pgb = new PathGradientBrush(path)
            {
                CenterPoint = new PointF(lampX, lampY + h * 0.05f),
                CenterColor = Color.FromArgb((int)(150 * _heat * flicker), 255, 150, 40),
                SurroundColors = new[] { Color.FromArgb(0, 255, 120, 20) },
            };
            g.FillPath(pgb, path);
        }
        // Warm pool of light on the straw.
        using (var path = new GraphicsPath())
        {
            path.AddEllipse(w * 0.12f, ground - h * 0.06f, w * 0.76f, h * 0.2f);
            using var pgb = new PathGradientBrush(path)
            {
                CenterColor = Color.FromArgb((int)(120 * _heat * flicker), 255, 200, 90),
                SurroundColors = new[] { Color.FromArgb(0, 255, 200, 90) },
            };
            g.FillPath(pgb, path);
        }

        DrawLamp(g, lampX, lampY, w, flicker);

        foreach (var c in _chicks.OrderBy(c => c.Size)) DrawChick(g, c, w, h, ground);
        foreach (var c in _chicks) if (c.BubbleT > 0 && c.Bubble is not null) DrawBubble(g, c, w, h, ground);

        using (var noteFont = new Font("Segoe UI Symbol", 16, GraphicsUnit.Pixel))
            foreach (var f in _floaters)
            {
                int alpha = (int)(255 * Math.Clamp(f.Life / 1.2f, 0, 1));
                if (f.Glyph == "●")
                {
                    var cs = g.Save();
                    g.TranslateTransform(f.X * w, f.Y * h);
                    g.RotateTransform(f.Angle);
                    g.ScaleTransform(1, (float)Math.Abs(Math.Cos(f.Angle * Math.PI / 90)) + 0.15f);
                    using var b = new SolidBrush(Color.FromArgb(alpha, f.Color));
                    g.FillRectangle(b, -f.Size / 2, -f.Size * 0.3f, f.Size, f.Size * 0.6f);
                    g.Restore(cs);
                    continue;
                }
                var st = g.Save();
                g.TranslateTransform(f.X * w, f.Y * h);
                g.RotateTransform(f.Angle);
                using var font = new Font("Segoe UI Symbol", f.Size, GraphicsUnit.Pixel);
                using var nb = new SolidBrush(Color.FromArgb(alpha, f.Color));
                g.DrawString(f.Glyph, font, nb, -f.Size / 2, -f.Size / 2);
                g.Restore(st);
            }

        DrawThermometer(g, w, h);
        DrawCaption(g, w, h);
    }

    private void DrawLamp(Graphics g, float x, float y, int w, float flicker)
    {
        float r = Math.Max(26, w * 0.11f);
        using (var cord = new Pen(Color.FromArgb(20, 20, 20), Math.Max(2, w / 200f)))
            g.DrawLine(cord, x, 0, x, y - r * 0.55f);
        // Reflector dome.
        using (var dome = new GraphicsPath())
        {
            dome.AddArc(x - r, y - r * 0.9f, r * 2, r * 1.8f, 180, 180);
            dome.CloseFigure();
            using var b = new LinearGradientBrush(new RectangleF(x - r, y - r, r * 2, r), Color.FromArgb(225, 228, 232), Color.FromArgb(90, 94, 100), 0f)
            {
                InterpolationColors = new ColorBlend
                {
                    Colors = new[] { Color.FromArgb(90, 94, 100), Color.FromArgb(240, 242, 245), Color.FromArgb(150, 154, 160), Color.FromArgb(70, 72, 78) },
                    Positions = new[] { 0f, 0.35f, 0.7f, 1f },
                },
            };
            g.FillPath(b, dome);
        }
        using (var cap = new SolidBrush(Color.FromArgb(60, 60, 64)))
            g.FillRectangle(cap, x - r * 0.18f, y - r * 1.05f, r * 0.36f, r * 0.22f);
        // Bulb.
        var bulb = new RectangleF(x - r * 0.55f, y - r * 0.25f, r * 1.1f, r * 0.7f);
        using (var path = new GraphicsPath())
        {
            path.AddEllipse(bulb);
            using var pgb = new PathGradientBrush(path)
            {
                CenterColor = Color.FromArgb(255, 255, 236, 180),
                SurroundColors = new[] { Color.FromArgb(255, (int)(230 * flicker), (int)(70 * _heat), 20) },
            };
            g.FillPath(pgb, path);
        }
        using (var rim = new Pen(Color.FromArgb(200, 205, 210), Math.Max(2, r * 0.08f)))
            g.DrawArc(rim, x - r, y - r * 0.9f, r * 2, r * 1.8f, 180, 180);
    }

    private void DrawChick(Graphics g, Chick c, int w, int h, float ground)
    {
        float s = ChickSize(w, h, c);
        var (bob, tilt) = Dance(c);
        float cx = c.X * w;
        float lift = c.Hop * s * 1.3f + bob * s;
        float baseY = ground + s * 0.1f - lift;

        // Shadow.
        using (var sh = new SolidBrush(Color.FromArgb(70, 0, 0, 0)))
            g.FillEllipse(sh, cx - s * 0.9f, ground + s * 0.02f, s * 1.8f, s * 0.35f);

        var state = g.Save();
        g.TranslateTransform(cx, baseY);
        float peck = c.Act == Act.Peck ? (float)Math.Sin(Math.PI * Math.Min(1, c.ActT / c.ActLen) * 2) : 0;
        g.RotateTransform(c.Facing * (Math.Max(0, peck) * 38 + tilt));
        if (c.Facing < 0) g.ScaleTransform(-1, 1);

        // Feet.
        using (var foot = new Pen(Color.FromArgb(240, 140, 30), Math.Max(2, s * 0.09f)) { StartCap = LineCap.Round, EndCap = LineCap.Round })
        {
            float step = c.Act == Act.Walk ? (float)Math.Sin(_clock.Elapsed.TotalSeconds * 14) * s * 0.15f : 0;
            foreach (float fx in new[] { -0.3f, 0.3f })
            {
                float ox = fx * s + (fx > 0 ? step : -step);
                g.DrawLine(foot, ox, -s * 0.35f, ox, 0);
                g.DrawLine(foot, ox, 0, ox + s * 0.22f, s * 0.03f);
                g.DrawLine(foot, ox, 0, ox - s * 0.12f, s * 0.05f);
            }
        }

        // Body with fluffy edge.
        var body = new RectangleF(-s * 1.05f, -s * 1.95f, s * 2.1f, s * 1.75f);
        var light = Color.FromArgb(255, 241, 150);
        var deep = Color.FromArgb(245, 190, 35);
        using (var fluff = new SolidBrush(deep))
            for (int i = 0; i < 16; i++)
            {
                double a = i / 16.0 * Math.PI * 2;
                float fx = (float)Math.Cos(a) * body.Width / 2, fy = (float)Math.Sin(a) * body.Height / 2;
                float fr = s * 0.2f;
                g.FillEllipse(fluff, body.X + body.Width / 2 + fx - fr, body.Y + body.Height / 2 + fy - fr, fr * 2, fr * 2);
            }
        FillFluffy(g, body, light, deep);

        // Wing.
        float flap = c.Act == Act.Hop ? (float)Math.Sin(_clock.Elapsed.TotalSeconds * 30) * 25 : (MusicPlaying ? tilt * 2 : 0);
        var ws = g.Save();
        g.TranslateTransform(-s * 0.25f, -s * 1.15f);
        g.RotateTransform(-15 - flap);
        using (var wing = new SolidBrush(Color.FromArgb(240, 178, 30)))
            g.FillEllipse(wing, -s * 0.55f, -s * 0.3f, s * 1.0f, s * 0.62f);
        g.Restore(ws);

        // Head.
        float hx = s * 0.42f, hy = -s * 2.15f, hr = s * 0.68f;
        var head = new RectangleF(hx - hr, hy - hr, hr * 2, hr * 2);
        FillFluffy(g, head, light, deep);
        using (var tuft = new Pen(deep, Math.Max(1.5f, s * 0.08f)) { StartCap = LineCap.Round, EndCap = LineCap.Round })
        {
            g.DrawBezier(tuft, hx - s * 0.05f, hy - hr * 0.95f, hx - s * 0.1f, hy - hr * 1.4f, hx + s * 0.15f, hy - hr * 1.45f, hx + s * 0.1f, hy - hr * 1.2f);
            g.DrawBezier(tuft, hx + s * 0.1f, hy - hr * 0.95f, hx + s * 0.2f, hy - hr * 1.35f, hx + s * 0.4f, hy - hr * 1.3f, hx + s * 0.32f, hy - hr * 1.1f);
        }

        // Cheek.
        using (var blush = new SolidBrush(Color.FromArgb(90, 255, 120, 120)))
            g.FillEllipse(blush, hx + s * 0.05f, hy + s * 0.12f, s * 0.32f, s * 0.2f);

        // Eye.
        float ex = hx + s * 0.25f, ey = hy - s * 0.1f, er = s * 0.11f;
        if (c.Wear == Wear.Shades)
        {
            using var lens = new SolidBrush(Color.FromArgb(20, 20, 24));
            using var lp = Theme.Rounded(new RectangleF(ex - er * 2.6f, ey - er * 1.5f, er * 4.6f, er * 2.8f), er);
            g.FillPath(lens, lp);
            using var arm = new Pen(Color.FromArgb(20, 20, 24), Math.Max(1.5f, s * 0.06f));
            g.DrawLine(arm, ex - er * 2.6f, ey - er * 0.6f, hx - hr * 0.75f, ey - er * 0.9f);
            using var glare = new Pen(Color.FromArgb(160, 255, 255, 255), Math.Max(1, s * 0.04f));
            g.DrawLine(glare, ex - er * 1.6f, ey - er * 0.9f, ex - er * 0.6f, ey - er * 0.1f);
        }
        else if (c.BlinkT > 0)
        {
            using var lid = new Pen(Color.FromArgb(30, 20, 10), Math.Max(1.5f, s * 0.06f)) { StartCap = LineCap.Round, EndCap = LineCap.Round };
            g.DrawArc(lid, ex - er, ey - er * 0.6f, er * 2, er * 1.3f, 20, 140);
        }
        else
        {
            using var eye = new SolidBrush(Color.FromArgb(25, 18, 10));
            g.FillEllipse(eye, ex - er, ey - er * 1.2f, er * 2, er * 2.4f);
            using var glint = new SolidBrush(Color.White);
            g.FillEllipse(glint, ex - er * 0.2f, ey - er * 0.9f, er * 0.8f, er * 0.8f);
        }

        // Beak (opens while it cheeps).
        bool open = c.BubbleT > 1.8f && (int)(c.BubbleT * 12) % 2 == 0;
        float bx = hx + hr * 0.92f, by = hy + s * 0.08f;
        using (var beak = new SolidBrush(Color.FromArgb(245, 128, 24)))
        {
            g.FillPolygon(beak, new[] { new PointF(bx - s * 0.05f, by - s * 0.14f), new PointF(bx + s * 0.32f, by - (open ? s * 0.08f : 0)), new PointF(bx - s * 0.05f, by + s * 0.02f) });
            g.FillPolygon(beak, new[] { new PointF(bx - s * 0.05f, by + s * 0.02f), new PointF(bx + s * 0.25f, by + (open ? s * 0.12f : s * 0.01f)), new PointF(bx - s * 0.05f, by + s * 0.14f) });
        }

        switch (c.Wear)
        {
            case Wear.Hat:
            {
                using var brim = new SolidBrush(Color.FromArgb(38, 34, 40));
                g.FillEllipse(brim, hx - hr * 1.05f, hy - hr * 1.0f, hr * 2.1f, hr * 0.45f);
                using var crown = Theme.Rounded(new RectangleF(hx - hr * 0.6f, hy - hr * 1.45f, hr * 1.2f, hr * 0.62f), hr * 0.15f);
                g.FillPath(brim, crown);
                using var band = new SolidBrush(Theme.Amber);
                g.FillRectangle(band, hx - hr * 0.6f, hy - hr * 1.0f, hr * 1.2f, hr * 0.14f);
                break;
            }
            case Wear.Beret:
            {
                using var beret = new SolidBrush(Color.FromArgb(170, 30, 40));
                g.FillEllipse(beret, hx - hr * 0.95f, hy - hr * 1.25f, hr * 1.7f, hr * 0.7f);
                g.FillEllipse(beret, hx - hr * 0.05f, hy - hr * 1.4f, hr * 0.2f, hr * 0.2f);
                break;
            }
            case Wear.BowTie:
            {
                using var bow = new SolidBrush(Color.FromArgb(200, 30, 40));
                float tx = hx - s * 0.1f, ty = hy + hr * 0.95f;
                g.FillPolygon(bow, new[] { new PointF(tx, ty), new PointF(tx - s * 0.32f, ty - s * 0.16f), new PointF(tx - s * 0.32f, ty + s * 0.16f) });
                g.FillPolygon(bow, new[] { new PointF(tx, ty), new PointF(tx + s * 0.32f, ty - s * 0.16f), new PointF(tx + s * 0.32f, ty + s * 0.16f) });
                g.FillEllipse(bow, tx - s * 0.07f, ty - s * 0.07f, s * 0.14f, s * 0.14f);
                break;
            }
        }
        g.Restore(state);
    }

    private static void FillFluffy(Graphics g, RectangleF r, Color light, Color deep)
    {
        using var path = new GraphicsPath();
        path.AddEllipse(r);
        using var pgb = new PathGradientBrush(path)
        {
            CenterPoint = new PointF(r.X + r.Width * 0.42f, r.Y + r.Height * 0.38f),
            CenterColor = light,
            SurroundColors = new[] { deep },
        };
        g.FillPath(pgb, path);
    }

    private static float ChickSize(int w, int h, Chick c) => Math.Min(w * 0.058f, h * 0.075f) * c.Size;

    private void DrawBubble(Graphics g, Chick c, int w, int h, float ground)
    {
        float s = ChickSize(w, h, c);
        int stagger = _chicks.IndexOf(c) % 2;
        using var font = Theme.SemiFont(Math.Max(7.5f, s * 0.32f));
        var size = g.MeasureString(c.Bubble!, font);
        float bx = Math.Clamp(c.X * w - size.Width / 2, 4, w - size.Width - 12);
        float by = ground - s * 3.6f - size.Height - c.Hop * s * 1.3f - stagger * (size.Height + 12);
        int alpha = (int)(255 * Math.Clamp(c.BubbleT / 0.4f, 0, 1));
        var rect = new RectangleF(bx - 6, by - 3, size.Width + 12, size.Height + 6);
        using var path = Theme.Rounded(rect, 9);
        using var fill = new SolidBrush(Color.FromArgb(alpha * 235 / 255, 255, 251, 238));
        g.FillPath(fill, path);
        g.FillPolygon(fill, new[] { new PointF(c.X * w - 4, rect.Bottom - 1), new PointF(c.X * w + 8, rect.Bottom - 1), new PointF(c.X * w + 1, rect.Bottom + 9) });
        using var text = new SolidBrush(Color.FromArgb(alpha, Theme.Ink));
        g.DrawString(c.Bubble, font, text, bx, by);
    }

    private void DrawThermometer(Graphics g, int w, int h)
    {
        float tx = w - 28, ty = h * 0.08f, th = h * 0.42f;
        using var glass = new SolidBrush(Color.FromArgb(200, 245, 240, 230));
        using var tube = Theme.Rounded(new RectangleF(tx, ty, 12, th), 6);
        g.FillPath(glass, tube);
        g.FillEllipse(glass, tx - 5, ty + th - 6, 22, 22);
        float level = th * (0.35f + 0.6f * _heat);
        using var red = new SolidBrush(Color.FromArgb(220, 40, 30));
        g.FillRectangle(red, tx + 3.5f, ty + th - level, 5, level);
        g.FillEllipse(red, tx - 1, ty + th - 2, 14, 14);
        using var f = Theme.DisplayFont(7);
        using var tb = new SolidBrush(Color.FromArgb(230, 255, 220, 150));
        var sz = g.MeasureString("HOT", f);
        g.DrawString("HOT", f, tb, tx + 6 - sz.Width / 2, ty - sz.Height - 2);
    }

    private void DrawCaption(Graphics g, int w, int h)
    {
        using var big = Theme.DisplayFont(15);
        using var small = Theme.TextFont(8);
        using var cream = new SolidBrush(Color.FromArgb(255, 244, 228));
        using var amber = new SolidBrush(Theme.Amber);
        g.DrawString("HOT CHICKS", big, cream, 12, h - 54);
        g.DrawString(_busy ? "under the heat lamp, working hard" : "live under the heat lamp", small, amber, 15, h - 26);
    }

    private void PaintSlideshow(Graphics g)
    {
        int w = ClientSize.Width, h = ClientSize.Height;
        g.Clear(Color.Black);
        double t = _clock.Elapsed.TotalSeconds - _slideStart;
        float fade = (float)Math.Clamp(t / 1.0, 0, 1);
        if (_slidePrev is not null && fade < 1) DrawKenBurns(g, _slidePrev, w, h, t + 7, 1);
        if (_slideCur is not null) DrawKenBurns(g, _slideCur, w, h, t, fade);
        else
        {
            using var f = Theme.TextFont(10);
            g.DrawString("Loading your pictures…", f, Brushes.White, 14, 14);
        }
        using var cap = Theme.TextFont(8);
        using var shade = new SolidBrush(Color.FromArgb(140, 0, 0, 0));
        var sz = g.MeasureString(_slideCaption, cap);
        g.FillRectangle(shade, 0, h - sz.Height - 10, Math.Min(w, sz.Width + 20), sz.Height + 10);
        g.DrawString(_slideCaption, cap, Brushes.White, 10, h - sz.Height - 5);
    }

    private static void DrawKenBurns(Graphics g, Bitmap bmp, int w, int h, double t, float alpha)
    {
        float zoom = 1.0f + (float)Math.Min(t, 8) * 0.012f;
        float s = Math.Max((float)w / bmp.Width, (float)h / bmp.Height) * zoom;
        float dw = bmp.Width * s, dh = bmp.Height * s;
        float pan = (float)Math.Min(t, 8) / 8f;
        float x = (w - dw) * (0.5f + 0.3f * (pan - 0.5f)), y = (h - dh) / 2;
        using var ia = new System.Drawing.Imaging.ImageAttributes();
        var cm = new System.Drawing.Imaging.ColorMatrix { Matrix33 = alpha };
        ia.SetColorMatrix(cm);
        g.DrawImage(bmp, new Rectangle((int)x, (int)y, (int)dw, (int)dh), 0, 0, bmp.Width, bmp.Height, GraphicsUnit.Pixel, ia);
    }
}
