using System.Diagnostics;
using Pandrew.Core;
using Pandrew.Core.Documents;
using Pandrew.Core.Pdf;

namespace Pandrew;

internal sealed class MainForm : Form
{
    private readonly Settings _settings;
    private readonly Header _header = new() { Dock = DockStyle.Top };
    private readonly ListBox _list = new()
    {
        Dock = DockStyle.Fill, DrawMode = DrawMode.OwnerDrawFixed, BorderStyle = BorderStyle.None,
        BackColor = Theme.Paper, IntegralHeight = false, SelectionMode = SelectionMode.MultiExtended,
    };
    private readonly PreviewView _preview = new() { Dock = DockStyle.Fill };
    private readonly ChickScene _scene = new() { Dock = DockStyle.Fill };
    private readonly NowPlaying _now = new() { Dock = DockStyle.Fill };
    private readonly ComboBox _mode = Combo("One PDF with everything", "One PDF per file");
    private readonly ComboBox _page = Combo("A4 pages", "Letter pages", "Photo-shaped pages");
    private readonly ComboBox _quality = Combo("Best quality", "Balanced size", "Small (e-mail)");
    private readonly CheckBox _ocr = new() { Text = "Searchable (OCR)", AutoSize = true, Font = Theme.SemiFont(9), ForeColor = Theme.Ink, Margin = new Padding(0, 6, 14, 0) };
    private readonly CheckBox _smart = new() { Text = "Name from contents", AutoSize = true, Font = Theme.SemiFont(9), ForeColor = Theme.Ink, Margin = new Padding(0, 6, 14, 0) };
    private readonly NameService _names = new();
    private Task<DocumentToolkit>? _toolkit;
    private readonly List<string> _log = new();
    private readonly FlatButton _convert = new("MAKE PDF", Theme.Amber, Theme.Ink, 12, bold: true);
    private readonly ProgressBar _progress = new() { Width = 220, Height = 10, Visible = false, Style = ProgressBarStyle.Continuous };
    private readonly Label _status = new() { AutoSize = true, ForeColor = Theme.Muted, Font = Theme.TextFont(9), Padding = new Padding(0, 6, 0, 0) };
    private readonly LinkLabel _openLink = new() { AutoSize = true, Text = "Open PDF", Visible = false, Font = Theme.SemiFont(9), LinkColor = Theme.Blue, Padding = new Padding(8, 6, 0, 0) };
    private readonly LinkLabel _folderLink = new() { AutoSize = true, Text = "Show in folder", Visible = false, Font = Theme.SemiFont(9), LinkColor = Theme.Blue, Padding = new Padding(8, 6, 0, 0) };
    private readonly FlatButton _play = new("▶  Play", Theme.Blue, Color.White);
    private readonly FlatButton _next = new("⏭", Color.FromArgb(48, 48, 54), Color.White);
    private readonly TrackBar _volume = new() { Minimum = 0, Maximum = 100, TickStyle = TickStyle.None, Width = 84, AutoSize = false, Height = 26 };
    private readonly CheckBox _vinyl = new() { Text = "Vinyl", ForeColor = Color.FromArgb(200, 200, 200), AutoSize = true, Font = Theme.TextFont(8.5f), Padding = new Padding(0, 4, 0, 0) };
    private readonly FlatButton _chicksTab = new("Hot chicks", Theme.Amber, Theme.Ink, 9);
    private readonly FlatButton _slidesTab = new("My slideshow…", Color.FromArgb(70, 50, 36), Color.White, 9);
    private readonly ThumbLoader _thumbs;
    private readonly System.Windows.Forms.Timer _ui = new() { Interval = 250 };
    private JazzPlayer? _player;
    private CancellationTokenSource? _work;
    private int _previewVersion;
    private string? _lastOutput;
    private static readonly StringFormat RowText = new() { Trimming = StringTrimming.EllipsisPath, FormatFlags = StringFormatFlags.NoWrap };
    private readonly System.Windows.Forms.Timer _previewDebounce = new() { Interval = 120 };
    private (PhotoItem Item, int Rotation)? _shown;
    private bool _closeAfterWork;
    private Panel _left = null!, _right = null!;
    private int _dragFrom = -1;
    private Point _dragStart;

    public MainForm(Settings settings, IEnumerable<string> initialFiles)
    {
        _settings = settings;
        Text = "Pandrew – All to PDF";
        Icon = Theme.AppIcon();
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96, 96);
        BackColor = Theme.Paper;
        MinimumSize = new Size(940, 620);
        Size = new Size(1320, 820);
        StartPosition = FormStartPosition.CenterScreen;
        KeyPreview = true;
        AllowDrop = true;
        Font = Theme.TextFont(9);

        _thumbs = new ThumbLoader(this, () => _list.Invalidate());
        BuildLayout();
        WireEvents();

        _mode.SelectedIndex = Math.Clamp(settings.Mode, 0, 1);
        _page.SelectedIndex = Math.Clamp(settings.Page, 0, 2);
        _quality.SelectedIndex = Math.Clamp(settings.Quality, 0, 2);
        _volume.Value = (int)(settings.Volume * 100);
        _vinyl.Checked = settings.Vinyl;
        _ocr.Checked = settings.Ocr;
        _smart.Checked = settings.SmartNames;
        _toolkit = Task.Run(() => Toolkit.Create(ocr: true, s => { lock (_log) _log.Add(s); }));
        AddFiles(initialFiles);
        UpdateState();
    }

    private static ComboBox Combo(params string[] items)
    {
        var c = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = 178, FlatStyle = FlatStyle.Flat, Font = Theme.TextFont(9.5f), Margin = new Padding(0, 4, 8, 0) };
        c.Items.AddRange(items);
        return c;
    }

    // ───────────── layout ─────────────

    private void BuildLayout()
    {
        _header.Height = 118;

        // Left: the photo list.
        var left = _left = new Panel { Dock = DockStyle.Left, Width = 340, BackColor = Theme.PaperDark, Padding = new Padding(10, 10, 6, 10) };
        var addBar = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 40, WrapContents = false, BackColor = Theme.PaperDark };
        var add = new FlatButton("+ Add files", Theme.Blue, Color.White, 9.5f);
        var addFolder = new FlatButton("+ Folder", Theme.Blue, Color.White, 9.5f);
        add.Click += (_, _) => PickFiles();
        addFolder.Click += (_, _) => PickFolder();
        addBar.Controls.AddRange(new Control[] { add, addFolder });
        var listTitle = new Label { Dock = DockStyle.Top, Height = 26, Text = "YOUR FILES – in PDF page order", Font = Theme.SemiFont(8), ForeColor = Theme.Muted, Padding = new Padding(2, 8, 0, 0) };
        var editBar = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 40, WrapContents = false, BackColor = Theme.PaperDark, Padding = new Padding(0, 8, 0, 0) };
        var grey = Color.FromArgb(70, 68, 62);
        var up = new FlatButton("▲", grey, Color.White) { Padding = new Padding(6, 4, 6, 4) };
        var down = new FlatButton("▼", grey, Color.White) { Padding = new Padding(6, 4, 6, 4) };
        var rotate = new FlatButton("⟳", grey, Color.White) { Padding = new Padding(8, 4, 8, 4) };
        var remove = new FlatButton("✕ Remove", grey, Color.White) { Padding = new Padding(6, 4, 6, 4) };
        var clear = new FlatButton("Clear", grey, Color.White) { Padding = new Padding(6, 4, 6, 4) };
        up.Click += (_, _) => MoveSelection(-1);
        down.Click += (_, _) => MoveSelection(1);
        rotate.Click += (_, _) => RotateSelected();
        remove.Click += (_, _) => RemoveSelected();
        clear.Click += (_, _) => { foreach (PhotoItem p in _list.Items) { p.Removed = true; p.Thumb?.Dispose(); p.Thumb = null; } _list.Items.Clear(); _shown = null; UpdateState(); };
        var tips = new ToolTip();
        tips.SetToolTip(clear, "Empty the list. Your files are not touched.");
        tips.SetToolTip(_ocr, "Read the words in photos and scans, so you can search and copy text in the PDF. Uses the OCR built into Windows.");
        tips.SetToolTip(_smart, "Propose a file name from what the document says – date, kind and sender – and, if you like, ask Claude or ChatGPT on this computer.");
        tips.SetToolTip(_next, "Next tune");
        tips.SetToolTip(_play, "Play or pause the Pandrew Trio (Ctrl+M)");
        tips.SetToolTip(up, "Move up (Ctrl+↑)");
        tips.SetToolTip(down, "Move down (Ctrl+↓)");
        tips.SetToolTip(rotate, "Rotate 90° clockwise (Ctrl+R)");
        tips.SetToolTip(remove, "Remove from the list (Delete). Your files are not touched.");
        editBar.Controls.AddRange(new Control[] { up, down, rotate, remove, clear });
        var listHost = new Panel { Dock = DockStyle.Fill, BackColor = Theme.Paper, Padding = new Padding(1) };
        listHost.Controls.Add(_list);
        left.Controls.Add(listHost);
        left.Controls.Add(editBar);
        left.Controls.Add(listTitle);
        left.Controls.Add(addBar);
        _list.ItemHeight = 68;

        // Right: chicks and music.
        var right = _right = new Panel { Dock = DockStyle.Right, Width = 410, BackColor = Theme.Ink };
        var tabs = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 38, BackColor = Color.FromArgb(40, 26, 18), Padding = new Padding(8, 6, 0, 0), WrapContents = false };
        tabs.Controls.AddRange(new Control[] { _chicksTab, _slidesTab });
        var music = new Panel { Dock = DockStyle.Bottom, Height = 132, BackColor = Theme.Ink };
        var nowHost = new Panel { Dock = DockStyle.Fill };
        nowHost.Controls.Add(_now);
        var controls = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 40, BackColor = Theme.Ink, Padding = new Padding(10, 4, 0, 0), WrapContents = false };
        var volLabel = new Label { Text = "🔈", AutoSize = true, ForeColor = Color.White, Font = new Font("Segoe UI Emoji", 10), Padding = new Padding(2, 5, 0, 0) };
        _volume.BackColor = Theme.Ink;
        controls.Controls.AddRange(new Control[] { _play, _next, volLabel, _volume, _vinyl });
        music.Controls.Add(nowHost);
        music.Controls.Add(controls);
        right.Controls.Add(_scene);
        right.Controls.Add(music);
        right.Controls.Add(tabs);

        // Bottom: options and the big button.
        var bottom = new Panel { Dock = DockStyle.Bottom, Height = 92, BackColor = Theme.Paper, Padding = new Padding(14, 10, 14, 10) };
        var rows = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, BackColor = Theme.Paper };
        var opts = new FlowLayoutPanel { AutoSize = true, WrapContents = false, BackColor = Theme.Paper, Margin = Padding.Empty };
        var second = new FlowLayoutPanel { AutoSize = true, WrapContents = false, BackColor = Theme.Paper, Margin = new Padding(0, 4, 0, 0) };
        var statusCol = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, AutoSize = true, WrapContents = false, Margin = new Padding(6, 0, 0, 0) };
        var statusRow = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = Padding.Empty };
        statusRow.Controls.AddRange(new Control[] { _status, _openLink, _folderLink });
        statusCol.Controls.AddRange(new Control[] { _progress, statusRow });
        opts.Controls.AddRange(new Control[] { _mode, _page, _quality });
        second.Controls.AddRange(new Control[] { _ocr, _smart, statusCol });
        rows.Controls.AddRange(new Control[] { opts, second });
        _convert.Dock = DockStyle.Right;
        _convert.AutoSize = false;
        _convert.Width = 190;
        var line = new Panel { Dock = DockStyle.Top, Height = 1, BackColor = Color.FromArgb(210, 204, 190) };
        bottom.Controls.Add(rows);
        bottom.Controls.Add(_convert);
        bottom.Controls.Add(line);

        Controls.Add(_preview);
        Controls.Add(left);
        Controls.Add(right);
        Controls.Add(bottom);
        Controls.Add(_header);
    }

    private void WireEvents()
    {
        _header.LinerNotesClicked += () => { using var f = new LinerNotes(); f.ShowDialog(this); };
        _list.DrawItem += DrawItem;
        _list.SelectedIndexChanged += (_, _) => { _previewDebounce.Stop(); _previewDebounce.Start(); UpdateState(); };
        _previewDebounce.Tick += (_, _) => { _previewDebounce.Stop(); ShowPreview(); };
        _list.MouseDown += (_, e) => { _dragFrom = _list.IndexFromPoint(e.Location); _dragStart = e.Location; };
        _list.MouseMove += (_, e) =>
        {
            if (e.Button != MouseButtons.Left || _dragFrom < 0) return;
            if (Math.Abs(e.Y - _dragStart.Y) < SystemInformation.DragSize.Height) return;
            _list.DoDragDrop(new DataObject("PandrewRow", _dragFrom), DragDropEffects.Move);
            _dragFrom = -1;
        };
        _list.AllowDrop = true;
        _list.DragOver += (_, e) =>
        {
            if (e.Data?.GetDataPresent("PandrewRow") == true) e.Effect = DragDropEffects.Move;
            else DragOverFiles(e);
        };
        _list.DragDrop += (_, e) =>
        {
            if (e.Data?.GetData("PandrewRow") is int from)
            {
                int to = _list.IndexFromPoint(_list.PointToClient(new Point(e.X, e.Y)));
                if (to < 0) to = _list.Items.Count - 1;
                if (to == from) return;
                var item = _list.Items[from];
                _list.Items.RemoveAt(from);
                _list.Items.Insert(to, item);
                _list.ClearSelected();
                _list.SelectedIndex = to;
            }
            else DropFiles(e);
        };
        DragEnter += (_, e) => DragOverFiles(e);
        DragOver += (_, e) => DragOverFiles(e);
        DragDrop += (_, e) => DropFiles(e);

        _convert.Click += (_, _) => { if (_work is null) Convert(); else _work.Cancel(); };
        _openLink.LinkClicked += (_, _) => Open(_lastOutput);
        _folderLink.LinkClicked += (_, _) => ShowInFolder(_lastOutput);

        _play.Click += (_, _) => ToggleMusic();
        _next.Click += (_, _) => { EnsurePlayer(); _player!.NextTune(); if (!_player.IsPlaying) ToggleMusic(); };
        _volume.ValueChanged += (_, _) => { if (_player is not null) _player.Volume = _volume.Value / 100f; _settings.Volume = _volume.Value / 100f; };
        _vinyl.CheckedChanged += (_, _) => { if (_player is not null) _player.Vinyl = _vinyl.Checked; _settings.Vinyl = _vinyl.Checked; };

        _chicksTab.Click += (_, _) => { _scene.ShowChicks(); _settings.ShowSlideshow = false; Tabs(); };
        _slidesTab.Click += (_, _) => PickSlideshow();

        _ui.Tick += (_, _) => { _now.Invalidate(); _scene.MusicPlaying = _fakeBand || _player is { IsPlaying: true, Pausing: false }; };
        _ui.Start();

        Shown += (_, _) =>
        {
            if (_settings.ShowSlideshow && Directory.Exists(_settings.SlideshowFolder) && _scene.ShowSlideshow(_settings.SlideshowFolder!) > 0) Tabs();
            if (_settings.MusicOn && Program.AutoPlayMusic) ToggleMusic();
        };
        FormClosing += (_, e) =>
        {
            if (_work is not null)
            {
                // Let the conversion stop cleanly (and remove its temporary file) before closing.
                e.Cancel = true;
                _closeAfterWork = true;
                _work.Cancel();
                SetStatus("Stopping…");
                return;
            }
            _settings.Mode = _mode.SelectedIndex;
            _settings.Page = _page.SelectedIndex;
            _settings.Quality = _quality.SelectedIndex;
            _settings.Ocr = _ocr.Checked;
            _settings.SmartNames = _smart.Checked;
            _settings.Save();
            _player?.Dispose();
        };
    }

    private void Tabs()
    {
        bool slides = _scene.Slideshow;
        _chicksTab.BackColor = slides ? Color.FromArgb(70, 50, 36) : Theme.Amber;
        _chicksTab.ForeColor = slides ? Color.White : Theme.Ink;
        _slidesTab.BackColor = slides ? Theme.Amber : Color.FromArgb(70, 50, 36);
        _slidesTab.ForeColor = slides ? Theme.Ink : Color.White;
    }

    private void PickSlideshow()
    {
        using var dlg = new FolderBrowserDialog { Description = "Choose a folder of pictures for the slideshow", UseDescriptionForTitle = true, SelectedPath = _settings.SlideshowFolder ?? "" };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        int n = _scene.ShowSlideshow(dlg.SelectedPath);
        if (n == 0)
        {
            MessageBox.Show(this, "There are no pictures in that folder.", "Pandrew", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        _settings.SlideshowFolder = dlg.SelectedPath;
        _settings.ShowSlideshow = true;
        Tabs();
    }

    // ───────────── music ─────────────

    private void EnsurePlayer()
    {
        if (_player is not null) return;
        _player = new JazzPlayer(_volume.Value / 100f, _vinyl.Checked);
        _scene.BeatClock = () => _player.Clock;
        _player.ChunkStarted += chunk =>
        {
            if (IsDisposed || !IsHandleCreated) return;
            BeginInvoke(() =>
            {
                _now.Tune = chunk.Tune;
                _now.Section = chunk.Section;
                _now.Detail = $"The Pandrew Trio · {chunk.Bpm} bpm · improvised just now";
                _now.Invalidate();
            });
        };
    }

    private void ToggleMusic()
    {
        EnsurePlayer();
        if (_player!.IsPlaying && !_player.Pausing)
        {
            _player.Pause();
            _settings.MusicOn = false;
        }
        else
        {
            _player.Play();
            _settings.MusicOn = true;
            if (_player.DeviceError is not null)
            {
                _now.Section = "No sound device found";
                _now.Detail = "Plug in speakers or headphones, then press Play.";
            }
        }
        bool playing = _player.IsPlaying && !_player.Pausing;
        _now.Playing = playing;
        _play.Text = playing ? "❚❚  Pause" : "▶  Play";
        _now.Invalidate();
    }

    // ───────────── photos ─────────────

    private void DragOverFiles(DragEventArgs e) =>
        e.Effect = e.Data?.GetDataPresent(DataFormats.FileDrop) == true ? DragDropEffects.Copy : DragDropEffects.None;

    private void DropFiles(DragEventArgs e)
    {
        if (e.Data?.GetData(DataFormats.FileDrop) is string[] paths) AddFiles(paths);
    }

    private void PickFiles()
    {
        using var dlg = new OpenFileDialog
        {
            Title = "Add files",
            Multiselect = true,
            Filter = "Everything Pandrew can read|" + string.Join(";", Imaging.Extensions.Concat(AllToPdf.OtherExtensions).Select(x => "*" + x)) +
                     "|Photos and scans|" + string.Join(";", Imaging.Extensions.Select(x => "*" + x)) +
                     "|PDF|*.pdf|Office documents|*.doc;*.docx;*.rtf;*.odt;*.xls;*.xlsx;*.ods;*.csv;*.ppt;*.pptx;*.odp" +
                     "|E-mails|*.eml;*.msg|Web pages and text|*.html;*.htm;*.txt;*.md;*.svg|All files|*.*",
        };
        if (dlg.ShowDialog(this) == DialogResult.OK) AddFiles(dlg.FileNames);
    }

    private void PickFolder()
    {
        using var dlg = new FolderBrowserDialog { Description = "Add every photo and document in a folder (and its sub-folders)", UseDescriptionForTitle = true };
        if (dlg.ShowDialog(this) == DialogResult.OK) AddFiles(new[] { dlg.SelectedPath });
    }

    public void AddFiles(IEnumerable<string> paths)
    {
        var files = new List<string>();
        foreach (var p in paths)
        {
            try
            {
                if (Directory.Exists(p))
                    files.AddRange(Directory.EnumerateFiles(p, "*", SearchOption.AllDirectories).Where(AllToPdf.LooksSupported).OrderBy(x => x, StringComparer.OrdinalIgnoreCase));
                else if (File.Exists(p)) files.Add(p);
            }
            catch { }
        }
        var existing = new HashSet<string>(_list.Items.Cast<PhotoItem>().Select(i => i.Path), StringComparer.OrdinalIgnoreCase);
        int px = (int)(56 * DeviceDpi / 96.0 * 1.5);
        int added = 0;
        _list.BeginUpdate();
        foreach (var f in files.Where(f => existing.Add(f)))
        {
            var item = new PhotoItem(f);
            _list.Items.Add(item);
            _thumbs.Load(item, px);
            added++;
        }
        _list.EndUpdate();
        if (added > 0 && _list.SelectedIndex < 0) _list.SelectedIndex = 0;
        if (added > 0) SetStatus($"Added {added} file{(added == 1 ? "" : "s")}.");
        else if (files.Count == 0 && paths.Any()) SetStatus("Nothing Pandrew can read was found there.");
        UpdateState();
    }

    private void MoveSelection(int dir)
    {
        var idx = _list.SelectedIndices.Cast<int>().OrderBy(i => dir > 0 ? -i : i).ToList();
        if (idx.Count == 0) return;
        if (dir < 0 && idx.Min() == 0 || dir > 0 && idx.Max() == _list.Items.Count - 1) return;
        _list.BeginUpdate();
        var moved = new List<int>();
        foreach (int i in idx)
        {
            var item = _list.Items[i];
            _list.Items.RemoveAt(i);
            _list.Items.Insert(i + dir, item);
            moved.Add(i + dir);
        }
        _list.ClearSelected();
        foreach (int i in moved) _list.SetSelected(i, true);
        _list.EndUpdate();
    }

    private void RotateSelected()
    {
        int px = (int)(56 * DeviceDpi / 96.0 * 1.5);
        foreach (PhotoItem p in _list.SelectedItems)
        {
            p.Rotation = (p.Rotation + 90) % 360;
            _thumbs.Load(p, px);
        }
        ShowPreview();
    }

    private void RemoveSelected()
    {
        int first = _list.SelectedIndex;
        foreach (var p in _list.SelectedItems.Cast<PhotoItem>().ToList())
        {
            p.Removed = true;
            p.Thumb?.Dispose();
            p.Thumb = null;
            _list.Items.Remove(p);
        }
        if (_list.Items.Count > 0) _list.SelectedIndex = Math.Min(Math.Max(0, first), _list.Items.Count - 1);
        UpdateState();
    }

    private void DrawItem(object? sender, DrawItemEventArgs e)
    {
        if (e.Index < 0 || e.Index >= _list.Items.Count) return;
        var item = (PhotoItem)_list.Items[e.Index];
        var g = e.Graphics;
        Theme.HighQuality(g);
        bool sel = (e.State & DrawItemState.Selected) != 0;
        var r = e.Bounds;
        using (var bg = new SolidBrush(sel ? Theme.Blue : (e.Index % 2 == 0 ? Theme.Paper : Color.FromArgb(236, 231, 218)))) g.FillRectangle(bg, r);
        float k = DeviceDpi / 96f;
        int pad = (int)(6 * k), box = r.Height - 2 * pad;
        var thumbRect = new Rectangle(r.X + pad + (int)(26 * k), r.Y + pad, box, box);
        using (var num = Theme.DisplayFont(11))
        using (var nb = new SolidBrush(sel ? Theme.Amber : Color.FromArgb(160, 150, 130)))
            g.DrawString((e.Index + 1).ToString("00"), num, nb, r.X + pad - 2 * k, r.Y + r.Height / 2f - 10 * k);
        using (var frame = new SolidBrush(Color.FromArgb(sel ? 60 : 30, 0, 0, 0))) g.FillRectangle(frame, thumbRect);
        if (item.Thumb is { } t)
        {
            float s = Math.Min((float)box / t.Width, (float)box / t.Height);
            float w = t.Width * s, h = t.Height * s;
            g.DrawImage(t, thumbRect.X + (box - w) / 2, thumbRect.Y + (box - h) / 2, w, h);
        }
        else if (item.Error is not null)
        {
            using var f = Theme.DisplayFont(16);
            g.DrawString("!", f, Brushes.OrangeRed, thumbRect.X + box / 2f - 6 * k, thumbRect.Y + box / 2f - 14 * k);
        }
        float tx = thumbRect.Right + 10 * k;
        using var nameFont = Theme.SemiFont(9.5f);
        using var infoFont = Theme.TextFont(8.5f);
        using var ink = new SolidBrush(sel ? Color.White : Theme.Ink);
        using var muted = new SolidBrush(item.Error is not null ? Color.OrangeRed : sel ? Color.FromArgb(200, 210, 235) : Theme.Muted);
        var fmt = RowText;
        g.DrawString(item.Name, nameFont, ink, new RectangleF(tx, r.Y + 14 * k, r.Right - tx - 6 * k, 20 * k), fmt);
        string info = item.Info + (item.Rotation != 0 ? $" · rotated {item.Rotation}°" : "");
        g.DrawString(info, infoFont, muted, new RectangleF(tx, r.Y + 34 * k, r.Right - tx - 6 * k, 18 * k), fmt);
    }

    private void ShowPreview()
    {
        if (_list.SelectedItem is PhotoItem same && _shown is { } s && s.Item == same && s.Rotation == same.Rotation) return;
        int v = ++_previewVersion;
        if (_list.SelectedItem is not PhotoItem item)
        {
            _shown = null;
            _preview.Empty = _list.Items.Count == 0;
            _preview.Show(null, "", "Select a file to preview it.");
            return;
        }
        _preview.Empty = false;
        _preview.Show(null, "", "Loading " + item.Name + "…");
        int rotation = item.Rotation;
        uint px = (uint)Math.Clamp(Math.Max(_preview.Width, _preview.Height) * 1.4, 800, 2400);
        _shown = (item, rotation);
        Task.Run(() =>
        {
            if (v != _previewVersion) return ((Bitmap?)null, (string?)null); // superseded before it started
            try
            {
                if (Imaging.SniffFile(item.Path) == SniffedFormat.Unknown)
                {
                    if (DocThumbs.IsPdf(item.Path)) return (DocThumbs.Make(item.Path, (int)px).Bitmap, (string?)null);
                    // Office files, web pages, e-mails: a card now; the real pages appear in the PDF.
                    var (label, kind) = DocThumbs.Describe(Path.GetExtension(item.Path).ToLowerInvariant());
                    return (DocThumbs.Card(label, (int)Math.Min(px, 700)), (string?)$"{kind} – {HowConverted(item.Path)}");
                }
                var p = Imaging.Preview(item.Path, px, rotation);
                using var ms = new MemoryStream(p.Jpeg);
                return (new Bitmap(ms), (string?)null);
            }
            catch (Exception ex) { return ((Bitmap?)null, Converter.Friendly(ex)); }
        }).ContinueWith(t =>
        {
            if (IsDisposed) return;
            BeginInvoke(() =>
            {
                var (bmp, err) = t.Result;
                if (v != _previewVersion) { bmp?.Dispose(); return; }
                string caption = $"{item.Name}  ·  item {_list.Items.IndexOf(item) + 1} of {_list.Items.Count}";
                if (bmp is not null && err is not null) { caption += "  ·  " + err; err = null; }
                _preview.Show(bmp, caption, err);
            });
        });
    }

    private void UpdateState()
    {
        bool any = _list.Items.Count > 0;
        _preview.Empty = !any;
        if (!any) _preview.Show(null, "");
        _convert.Enabled = any || _work is not null;
        _convert.BackColor = _convert.Enabled ? (_work is null ? Theme.Amber : Theme.Orange) : Color.FromArgb(200, 194, 180);
        if (!any && _work is null) SetStatus("Drop photos, scans, PDFs, office files or e-mails here to begin.");
    }

    private void SetStatus(string text, bool links = false)
    {
        _status.Text = text;
        _openLink.Visible = links;
        _folderLink.Visible = links;
    }

    // ───────────── convert ─────────────

    /// <summary>Which program will turn this file into PDF pages, in words for the preview.</summary>
    private string HowConverted(string path)
    {
        string ext = Path.GetExtension(path).ToLowerInvariant();
        if (MailToHtml.Handles(ext)) return "the message and its attachments become pages";
        if (TextToHtml.Handles(ext) && ext != ".csv") ext = ".html";
        var kit = _toolkit is { IsCompletedSuccessfully: true } t ? t.Result : null;
        var c = kit?.Converters.FirstOrDefault(c => c.IsAvailable && c.CanConvert(ext));
        return c is not null ? "converted with " + c.Name
            : kit is null ? "converted when you press Make PDF"
            : "needs Microsoft Office or the free LibreOffice to convert";
    }

    private async void Convert()
    {
        var items = _list.Items.Cast<PhotoItem>().ToList();
        if (items.Count == 0) return;
        bool perFile = _mode.SelectedIndex == 1;
        bool smart = _smart.Checked;
        string firstDir = Path.GetDirectoryName(items[0].Path) ?? Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        string startDir = Directory.Exists(_settings.LastOutputFolder) ? _settings.LastOutputFolder! : firstDir;
        string output, folder;
        if (perFile || smart)
        {
            using var dlg = new FolderBrowserDialog
            {
                Description = perFile ? "Where should the PDFs go?" : "Where should the PDF go? (Pandrew will suggest a name next.)",
                UseDescriptionForTitle = true, SelectedPath = startDir,
            };
            if (dlg.ShowDialog(this) != DialogResult.OK) return;
            folder = dlg.SelectedPath;
            output = perFile ? folder : Converter.UniquePath(folder, Converter.SafeName(items.Count == 1
                ? Path.GetFileNameWithoutExtension(items[0].Path) : $"Pandrew {DateTime.Now:yyyy-MM-dd HH.mm}"), ".pdf", new());
        }
        else
        {
            string suggested = items.Count == 1 ? Path.GetFileNameWithoutExtension(items[0].Path) : $"Pandrew {DateTime.Now:yyyy-MM-dd}";
            using var dlg = new SaveFileDialog { Title = "Save the PDF", Filter = "PDF|*.pdf", FileName = Converter.SafeName(suggested) + ".pdf", InitialDirectory = startDir, OverwritePrompt = true };
            if (dlg.ShowDialog(this) != DialogResult.OK) return;
            output = dlg.FileName;
            folder = Path.GetDirectoryName(output)!;
        }
        _settings.LastOutputFolder = folder;
        if (smart) _names.AskConsentOnce(this, _settings);

        var options = new AllToPdfOptions
        {
            Mode = perFile ? OutputMode.PdfPerPhoto : OutputMode.OnePdf,
            PageSize = _page.SelectedIndex switch { 1 => PageSize.Letter, 2 => PageSize.FitPhoto, _ => PageSize.A4 },
            Quality = (PdfQuality)_quality.SelectedIndex,
            Ocr = _ocr.Checked,
            Output = output,
        };
        var jobs = items.Select(i => new PhotoJob(i.Path, i.Rotation)).ToList();

        _work = new CancellationTokenSource();
        _convert.Text = "CANCEL";
        _progress.Visible = true;
        _progress.Value = 0;
        _progress.Maximum = jobs.Count;
        SetStatus("Getting ready…");
        _scene.SetBusy(true);
        UpdateState();
        var progress = new Progress<ConvertProgress>(p =>
        {
            _progress.Value = Math.Min(p.Done, _progress.Maximum);
            if (p.Done < p.Total) SetStatus($"{p.Done + 1} of {p.Total}: {p.CurrentFile}");
        });
        var sw = Stopwatch.StartNew();
        try
        {
            var token = _work.Token;
            var kit = await _toolkit!;
            var result = await Task.Run(() => AllToPdf.Run(jobs, options, kit, progress, token));
            var written = result.Written.Select(w => w.Path).ToList();

            if (smart && written.Count > 0 && !result.Cancelled)
            {
                if (perFile)
                {
                    // Name every PDF from its contents, three at a time.
                    int done = 0;
                    using var gate = new SemaphoreSlim(3);
                    var renames = result.Written.Select(async (w, i) =>
                    {
                        bool entered = false;
                        try
                        {
                            await gate.WaitAsync(token);
                            entered = true;
                            string name = await _names.BestAsync(w.Info, _settings, token);
                            written[i] = RenameTo(w.Path, name);
                        }
                        catch (OperationCanceledException) { /* the PDF keeps its first name */ }
                        catch (Exception ex) { lock (_log) _log.Add($"naming {w.Path}: {ex.Message}"); }
                        finally { if (entered) gate.Release(); }
                        if (!token.IsCancellationRequested) SetStatus($"Naming {Interlocked.Increment(ref done)} of {result.Written.Count} from their contents…");
                    }).ToList();
                    await Task.WhenAll(renames);
                }
                else
                {
                    var w = result.Written[0];
                    _scene.SetBusy(false);
                    SetStatus("Choose a name…");
                    using var dlg = new NameDialog(w.Info, _names, _settings, Path.GetFileNameWithoutExtension(w.Path));
                    if (dlg.ShowDialog(this) == DialogResult.OK) written[0] = RenameTo(w.Path, dlg.ChosenName);
                }
            }

            _lastOutput = perFile ? folder : written.FirstOrDefault();
            if (result.Cancelled)
            {
                SetStatus(written.Count == 0 ? "Cancelled. Nothing was saved." : $"Cancelled. {written.Count} PDF{(written.Count == 1 ? " was" : "s were")} already saved.", links: written.Count > 0);
                _openLink.Text = "Open folder";
                _folderLink.Visible = false;
                return;
            }
            if (written.Count > 0)
            {
                int pages = result.Written.Sum(w => w.Info.Pages), ocr = result.Written.Sum(w => w.Info.OcrPages);
                long bytes = written.Sum(f => File.Exists(f) ? new FileInfo(f).Length : 0);
                string size = bytes > 1 << 20 ? $"{bytes / 1048576.0:0.0} MB" : $"{Math.Max(1, bytes / 1024)} KB";
                string read = ocr > 0 ? $", {ocr} read by OCR" : "";
                SetStatus(perFile
                    ? $"Made {written.Count} PDFs – {pages} pages{read}, {size}, {sw.Elapsed.TotalSeconds:0} s."
                    : $"Made {Path.GetFileName(written[0])} – {pages} page{(pages == 1 ? "" : "s")}{read}, {size}.", links: true);
                _openLink.Text = perFile ? "Open folder" : "Open PDF";
                _folderLink.Visible = !perFile;
                _scene.Celebrate();
            }
            else SetStatus("No PDF was made.");
            var notes = result.Notes.Distinct().ToList();
            if (result.Failed.Count > 0 || notes.Count > 0)
            {
                var text = new System.Text.StringBuilder();
                if (result.Failed.Count > 0)
                {
                    text.AppendLine($"{result.Failed.Count} file{(result.Failed.Count == 1 ? " was" : "s were")} left out:\n");
                    foreach (var f in result.Failed.Take(12)) text.AppendLine($"• {Path.GetFileName(f.File)}: {f.Error}");
                    if (result.Failed.Count > 12) text.AppendLine($"…and {result.Failed.Count - 12} more.");
                }
                if (notes.Count > 0)
                {
                    if (text.Length > 0) text.AppendLine();
                    foreach (var n in notes.Take(8)) text.AppendLine("• " + n);
                }
                MessageBox.Show(this, text.ToString().TrimEnd(), "Pandrew", MessageBoxButtons.OK, result.Failed.Count > 0 ? MessageBoxIcon.Warning : MessageBoxIcon.Information);
            }
        }
        catch (OperationCanceledException) { SetStatus("Cancelled. Nothing was saved."); }
        catch (Exception ex)
        {
            SetStatus("Something went wrong.");
            MessageBox.Show(this, AllToPdf.Friendly(ex), "Pandrew", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        finally
        {
            _work.Dispose();
            _work = null;
            _convert.Text = "MAKE PDF";
            _progress.Visible = false;
            _scene.SetBusy(false);
            UpdateState();
            if (_closeAfterWork) BeginInvoke(Close);
        }
    }

    /// <summary>Gives a finished PDF its new name in the same folder, never overwriting another file.</summary>
    private static string RenameTo(string path, string stem)
    {
        string dir = Path.GetDirectoryName(path)!;
        stem = Converter.SafeName(stem);
        if (string.Equals(Path.GetFileNameWithoutExtension(path), stem, StringComparison.OrdinalIgnoreCase)) return path;
        string target = Converter.UniquePath(dir, stem, ".pdf", new());
        try { File.Move(path, target); return target; }
        catch { return path; }
    }

    private static void Open(string? path)
    {
        if (path is null) return;
        try { Process.Start(new ProcessStartInfo(path) { UseShellExecute = true }); } catch { }
    }

    private static void ShowInFolder(string? path)
    {
        if (path is null) return;
        try { Process.Start("explorer.exe", $"/select,\"{path}\""); } catch { }
    }

    // ───────────── keyboard ─────────────

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        switch (keyData)
        {
            case Keys.Control | Keys.O: PickFiles(); return true;
            case Keys.Control | Keys.Up: MoveSelection(-1); return true;
            case Keys.Control | Keys.Down: MoveSelection(1); return true;
            case Keys.Control | Keys.R: RotateSelected(); return true;
            case Keys.Control | Keys.M: ToggleMusic(); return true;
            case Keys.Control | Keys.Enter: if (_work is null && _list.Items.Count > 0) Convert(); return true;
            case Keys.Control | Keys.A when _list.Focused: for (int i = 0; i < _list.Items.Count; i++) _list.SetSelected(i, true); return true;
            case Keys.Delete when _list.Focused: RemoveSelected(); return true;
        }
        return base.ProcessCmdKey(ref msg, keyData);
    }

    protected override void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        _list.ItemHeight = Math.Min(255, (int)(68 * DeviceDpi / 96f));
        // Never open larger than the screen (small laptops, 1024×768, 150% scaling).
        var wa = Screen.FromControl(this).WorkingArea;
        MinimumSize = new Size(Math.Min(MinimumSize.Width, wa.Width), Math.Min(MinimumSize.Height, wa.Height));
        if (Width > wa.Width || Height > wa.Height)
        {
            Size = new Size(Math.Min(Width, wa.Width), Math.Min(Height, wa.Height));
            Location = new Point(wa.Left + (wa.Width - Width) / 2, wa.Top + (wa.Height - Height) / 2);
        }
        Proportions();
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        Proportions();
    }

    /// <summary>Side panels share the width sensibly on small and large windows.</summary>
    private void Proportions()
    {
        if (_left is null || _right is null) return;
        float k = DeviceDpi / 96f;
        int w = ClientSize.Width;
        _left.Width = (int)Math.Clamp(w * 0.27, 318 * k, 400 * k);
        _right.Width = (int)Math.Clamp(w * 0.31, 330 * k, 480 * k);
    }

    protected override void OnDpiChanged(DpiChangedEventArgs e)
    {
        base.OnDpiChanged(e);
        _list.ItemHeight = Math.Min(255, (int)(68 * e.DeviceDpiNew / 96f));
    }

    // ───────────── for the self-test ─────────────

    internal ChickScene Scene => _scene;
    internal void SelectIndex(int i) { if (i < _list.Items.Count) { _list.ClearSelected(); _list.SelectedIndex = i; } }
    internal bool ThumbsLoaded => _list.Items.Cast<PhotoItem>().All(p => p.Thumb is not null || p.Error is not null);
    internal void StartMusicForTest() { if (_player?.IsPlaying != true) ToggleMusic(); }

    private bool _fakeBand;

    /// <summary>Build machines have no sound card: let the chicks dance to a silent 138 bpm clock for the screenshot.</summary>
    internal void FakeBandForTest()
    {
        if (_player?.IsPlaying == true) return;
        var sw = Stopwatch.StartNew();
        _fakeBand = true;
        _scene.BeatClock = () => (sw.Elapsed.TotalSeconds, 138);
        _now.Playing = true;
        _now.Tune = "Pandrew’s Groove";
        _now.Section = "The head (silent: no sound card here)";
        _now.Invalidate();
    }
}
