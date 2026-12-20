using Pandrew.Core;
using Pandrew.Core.Documents;
using Pandrew.Core.Naming;

namespace Pandrew;

/// <summary>The helpers that can propose names: Pandrew's own rules always, Claude and ChatGPT when installed.</summary>
internal sealed class NameService
{
    public AiNamer Claude { get; } = new(AiHelper.Claude);
    public AiNamer ChatGpt { get; } = new(AiHelper.ChatGpt);

    public IEnumerable<AiNamer> Enabled(Settings s)
    {
        if (s.AskClaude && Claude.IsInstalled) yield return Claude;
        if (s.AskChatGpt && ChatGpt.IsInstalled) yield return ChatGpt;
    }

    /// <summary>For “one PDF per file”: no questions asked. Claude’s answer if it gives one, then ChatGPT’s, then Pandrew’s own.</summary>
    public async Task<string> BestAsync(DocumentInfo info, Settings s, CancellationToken ct)
    {
        var offline = DocumentNamer.Suggest(info);
        // Once one helper has answered, the other is stopped rather than left running.
        using var done = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var asks = Enabled(s).Select(n => Task.Run(() => n.Suggest(info, offline, done.Token), done.Token)).ToList();
        try
        {
            foreach (var t in asks)
            {
                try { if ((await t).Name is { } name) return name; }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested) { }
                catch (Exception) when (!ct.IsCancellationRequested) { }
            }
            return offline.Name;
        }
        finally
        {
            done.Cancel();
            try { await Task.WhenAll(asks); } catch { }
        }
    }

    /// <summary>
    /// The first time Claude Code or Codex is found, asks once whether to use them, and remembers the answer.
    /// </summary>
    public void AskConsentOnce(IWin32Window owner, Settings s)
    {
        if (s.AiConsentAsked || (!Claude.IsInstalled && !ChatGpt.IsInstalled)) return;
        string which = string.Join(" and ", new[] { Claude.IsInstalled ? "Claude (Claude Code)" : null, ChatGpt.IsInstalled ? "ChatGPT (Codex)" : null }.Where(x => x is not null));
        var answer = MessageBox.Show(owner,
            $"Pandrew found {which} on this computer.\n\nShould it also ask them to suggest names? To do that, Pandrew sends up to " +
            "6,000 characters of each document’s text through them, signed in with your own subscription (never an API key).\n\n" +
            "Without them, Pandrew still suggests names on its own, entirely on this computer. You can change this later in the naming window.",
            "Pandrew – names from Claude and ChatGPT", MessageBoxButtons.YesNo, MessageBoxIcon.Question);
        s.AskClaude = s.AskChatGpt = answer == DialogResult.Yes;
        s.AiConsentAsked = true;
        s.Save();
    }
}

/// <summary>“Name your PDF”: Pandrew’s suggestion at once, Claude’s and ChatGPT’s as they arrive, and a box to edit.</summary>
internal sealed class NameDialog : Form
{
    private readonly TextBox _name = new() { Font = Theme.TextFont(11), BorderStyle = BorderStyle.FixedSingle };
    private readonly CancellationTokenSource _cts = new();
    private readonly List<(RadioButton Radio, Label Text, string Source)> _rows = new();
    private bool _userTyped, _settingText;
    private readonly Settings _settings;

    public string ChosenName => Converter.SafeName(_name.Text.Trim().Length > 0 ? _name.Text.Trim() : "Document");

    public NameDialog(DocumentInfo info, NameService service, Settings settings, string currentName)
    {
        _settings = settings;
        Text = "Name your PDF – Pandrew";
        Icon = Theme.AppIcon();
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96, 96);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterParent;
        BackColor = Theme.Paper;
        Font = Theme.TextFont(9.5f);
        ClientSize = new Size(640, 340);
        Padding = new Padding(18);

        var offline = DocumentNamer.Suggest(info);
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, AutoSize = false };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 150));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));

        var title = new Label { Text = "Name your PDF", Font = Theme.DisplayFont(15), AutoSize = true, ForeColor = Theme.Blue, Margin = new Padding(0, 0, 0, 4) };
        string what = info.OcrPages > 0 ? $"Pandrew read {info.Pages} page{(info.Pages == 1 ? "" : "s")} ({info.OcrPages} by OCR)." : $"Pandrew read {info.Pages} page{(info.Pages == 1 ? "" : "s")}.";
        var intro = new Label { Text = what + " Pick a suggestion or type your own:", AutoSize = true, ForeColor = Theme.Muted, Margin = new Padding(0, 0, 0, 10) };
        layout.Controls.Add(title, 0, 0); layout.SetColumnSpan(title, 2);
        layout.Controls.Add(intro, 0, 1); layout.SetColumnSpan(intro, 2);

        AddRow(layout, "Pandrew (offline)", offline.Name, ready: true);
        foreach (var namer in new[] { service.Claude, service.ChatGpt })
        {
            bool enabled = namer.Helper == AiHelper.Claude ? settings.AskClaude : settings.AskChatGpt;
            string status = !namer.IsInstalled ? (namer.Helper == AiHelper.Claude ? "not installed (Claude Code)" : "not installed (Codex CLI)")
                : !enabled ? "switched off" : "asking…";
            var row = AddRow(layout, namer.DisplayName, status, ready: false);
            if (namer.IsInstalled && enabled) Ask(namer, info, offline, row);
        }

        var nameRow = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = new Padding(0, 12, 0, 0) };
        _name.Width = 540;
        nameRow.Controls.Add(_name);
        nameRow.Controls.Add(new Label { Text = ".pdf", AutoSize = true, Padding = new Padding(2, 6, 0, 0), ForeColor = Theme.Muted });
        layout.Controls.Add(nameRow); layout.SetColumnSpan(nameRow, 2);

        var askClaude = new CheckBox { Text = "Ask Claude", Checked = settings.AskClaude, AutoSize = true, Enabled = service.Claude.IsInstalled };
        var askGpt = new CheckBox { Text = "Ask ChatGPT", Checked = settings.AskChatGpt, AutoSize = true, Enabled = service.ChatGpt.IsInstalled };
        askClaude.CheckedChanged += (_, _) => { settings.AskClaude = askClaude.Checked; settings.AiConsentAsked = true; };
        askGpt.CheckedChanged += (_, _) => { settings.AskChatGpt = askGpt.Checked; settings.AiConsentAsked = true; };
        var privacy = new Label
        {
            AutoSize = true, MaximumSize = new Size(600, 0), ForeColor = Theme.Muted, Font = Theme.TextFont(8),
            Text = "Asking sends the first 6,000 characters of the document’s text through the Claude Code or Codex app on this computer, " +
                   "signed in with your own subscription. Pandrew never uses API keys. Takes effect from the next PDF.",
        };
        var opts = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = new Padding(0, 8, 0, 0) };
        opts.Controls.AddRange(new Control[] { askClaude, askGpt });
        layout.Controls.Add(opts); layout.SetColumnSpan(opts, 2);
        layout.Controls.Add(privacy); layout.SetColumnSpan(privacy, 2);

        var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, FlowDirection = FlowDirection.RightToLeft, Height = 44, Padding = new Padding(0, 8, 0, 0) };
        var save = new FlatButton("Save", Theme.Amber, Theme.Ink, 10, bold: true) { DialogResult = DialogResult.OK };
        var keep = new FlatButton("Keep “" + Shorten(currentName, 28) + "”", Color.FromArgb(70, 68, 62), Color.White, 9.5f) { DialogResult = DialogResult.Cancel };
        buttons.Controls.Add(save);
        buttons.Controls.Add(keep);
        AcceptButton = save;
        CancelButton = keep;

        Controls.Add(layout);
        Controls.Add(buttons);

        _name.TextChanged += (_, _) => { if (!_settingText) { _userTyped = true; foreach (var r in _rows) r.Radio.Checked = false; } };
        Choose(_rows[0]);
        FormClosed += (_, _) => _cts.Cancel();
        Shown += (_, _) => { _name.Focus(); _name.SelectAll(); };
    }

    private static string Shorten(string s, int n) => s.Length <= n ? s : s[..(n - 1)] + "…";

    private (RadioButton, Label, string) AddRow(TableLayoutPanel layout, string source, string text, bool ready)
    {
        var radio = new RadioButton { Text = source, AutoSize = true, Font = Theme.SemiFont(9.5f), Enabled = ready, Margin = new Padding(0, 4, 0, 4) };
        var label = new Label { Text = text, AutoSize = true, MaximumSize = new Size(460, 0), Font = Theme.TextFont(10), ForeColor = ready ? Theme.Ink : Theme.Muted, Margin = new Padding(0, 6, 0, 4), Cursor = ready ? Cursors.Hand : Cursors.Default };
        var row = (radio, label, source);
        radio.CheckedChanged += (_, _) => { if (radio.Checked) Choose(row); };
        label.Click += (_, _) => { if (radio.Enabled) radio.Checked = true; };
        layout.Controls.Add(radio);
        layout.Controls.Add(label);
        _rows.Add(row);
        return row;
    }

    private void Choose((RadioButton Radio, Label Text, string Source) row)
    {
        row.Radio.Checked = true;
        _settingText = true;
        _name.Text = row.Text.Text;
        _settingText = false;
        _userTyped = false;
    }

    private void Ask(AiNamer namer, DocumentInfo info, NameSuggestion offline, (RadioButton Radio, Label Text, string Source) row)
    {
        var ct = _cts.Token;
        Task.Run(() => namer.Suggest(info, offline, ct), ct).ContinueWith(t =>
        {
            if (IsDisposed || !IsHandleCreated || t.IsCanceled) return;
            BeginInvoke(() =>
            {
                if (IsDisposed) return;
                var (name, problem) = t.IsFaulted ? (null, t.Exception?.InnerException?.Message) : t.Result;
                if (name is null) { row.Text.Text = problem ?? "no answer"; return; }
                row.Text.Text = name;
                row.Text.ForeColor = Theme.Ink;
                row.Text.Cursor = Cursors.Hand;
                row.Radio.Enabled = true;
                // Prefer the assistants' names, unless the user has already typed or picked one.
                bool offlineChosen = _rows[0].Radio.Checked;
                if (!_userTyped && (offlineChosen || (row.Source == "ChatGPT" && !_rows[1].Radio.Checked))) Choose(row);
            });
        });
    }
}
