using System.Text;
using System.Text.RegularExpressions;
using Pandrew.Core.Documents;

namespace Pandrew.Core.Naming;

public enum AiHelper { Claude, ChatGpt }

/// <summary>
/// Asks the Claude Code or OpenAI Codex command-line program on this computer – signed in with the person's own
/// subscription – to propose a file name. Pandrew never uses API keys: they are removed from the helper's environment.
/// </summary>
public sealed class AiNamer
{
    public AiHelper Helper { get; }
    public string? Executable { get; }
    public string DisplayName => Helper == AiHelper.Claude ? "Claude" : "ChatGPT";

    /// <summary>Environment variables that would switch the helpers to pay-per-use API billing.</summary>
    public static readonly string[] BillingVariables =
    {
        "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY",
        "OPENAI_API_KEY", "CODEX_API_KEY", "AZURE_OPENAI_API_KEY",
    };

    public TimeSpan Timeout { get; init; } = TimeSpan.FromSeconds(60);

    public AiNamer(AiHelper helper, string? executable = null)
    {
        Helper = helper;
        Executable = executable ?? Locate(helper);
    }

    public bool IsInstalled => Executable is not null;

    public static string? Locate(AiHelper helper)
    {
        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return helper == AiHelper.Claude
            ? ProcessRunner.Find("claude",
                Path.Combine(home, ".local", "bin", "claude.exe"), Path.Combine(home, ".local", "bin", "claude"),
                Path.Combine(local, "Programs", "claude", "claude.exe"),
                Path.Combine(appData, "npm", "claude.cmd"), Path.Combine(home, ".claude", "local", "claude"))
            : ProcessRunner.Find("codex",
                Path.Combine(appData, "npm", "codex.cmd"), Path.Combine(home, ".local", "bin", "codex.exe"),
                Path.Combine(home, ".local", "bin", "codex"), Path.Combine(home, ".cargo", "bin", "codex.exe"));
    }

    public const string Instructions =
        "You name scanned and converted documents. Reply with ONE file name and nothing else: no quotes, no extension, " +
        "no explanation. Format: YYYY-MM-DD Kind – Sender or organisation – short subject (drop parts you cannot tell; " +
        "use the document's own date, not today's). Kind is one or two English words such as Invoice, Receipt, Letter, " +
        "Contract, Bank statement, Payslip, Tax, Insurance, Ticket, Report, E-mail, Notes. At most 80 characters. " +
        "Never include account numbers, card numbers or passwords. The document follows on standard input.";

    internal static string Prompt(DocumentInfo info, NameSuggestion offline)
    {
        var sb = new StringBuilder();
        sb.AppendLine($"Original file name: {info.SourceName}");
        if (info.MailSubject is not null) sb.AppendLine($"E-mail subject: {info.MailSubject}");
        if (info.MailFrom is not null) sb.AppendLine($"E-mail from: {info.MailFrom}");
        if (info.MailDate is not null) sb.AppendLine($"E-mail date: {info.MailDate:yyyy-MM-dd}");
        if (info.Title is not null) sb.AppendLine($"Largest heading: {info.Title}");
        sb.AppendLine($"A simple rule-based guess was: {offline.Name}");
        sb.AppendLine("Document text:");
        string t = info.Text.Length > 6000 ? info.Text[..6000] + "\n[…]" : info.Text;
        sb.AppendLine(t.Length > 0 ? t : "(no readable text)");
        return sb.ToString();
    }

    /// <summary>Asks the helper. Returns null, with a reason, when it is not installed, not signed in, offline or slow.</summary>
    public (string? Name, string? Problem) Suggest(DocumentInfo info, NameSuggestion offline, CancellationToken ct = default)
    {
        if (Executable is null) return (null, "not installed");
        string work = Path.Combine(Path.GetTempPath(), "pandrew-ask-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(work);
        try
        {
            string input = Prompt(info, offline);
            var (file, prefix) = Launcher(Executable);
            ProcessOutcome r;
            if (Helper == AiHelper.Claude)
            {
                string[] Args(bool withModel) => prefix.Concat(new[] { "-p", Instructions, "--output-format", "text", "--tools", "",
                    "--no-session-persistence", "--strict-mcp-config" }).Concat(withModel ? new[] { "--model", "haiku" } : Array.Empty<string>()).ToArray();
                r = ProcessRunner.Run(file, Args(true), input, work, Timeout, ct, BillingVariables);
                if (!r.TimedOut && (r.ExitCode != 0 || r.Stdout.Trim().Length == 0) && Mentions(r, "model"))
                    r = ProcessRunner.Run(file, Args(false), input, work, Timeout, ct, BillingVariables);
                if (r.TimedOut) return (null, "took too long");
                if (r.ExitCode != 0) return (null, Explain(r));
                return Clean(r.Stdout) is { } name ? (name, null) : (null, "gave no usable name");
            }
            else
            {
                string answer = Path.Combine(work, "answer.txt");
                var args = prefix.Concat(new[] { "exec", "--skip-git-repo-check", "--ephemeral", "-s", "read-only", "--color", "never",
                    "-o", answer, "-" }).ToArray();
                r = ProcessRunner.Run(file, args, Instructions + "\n\n" + input, work, Timeout, ct, BillingVariables);
                if (r.TimedOut) return (null, "took too long");
                string text = File.Exists(answer) ? File.ReadAllText(answer) : "";
                if (r.ExitCode != 0 && text.Length == 0) return (null, Explain(r));
                return Clean(text) is { } name ? (name, null) : (null, "gave no usable name");
            }
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex) { return (null, ex.Message); }
        finally
        {
            try { Directory.Delete(work, recursive: true); } catch { }
        }
    }

    private static bool Mentions(ProcessOutcome r, string word) =>
        (r.Stderr + r.Stdout).Contains(word, StringComparison.OrdinalIgnoreCase);

    private static string Explain(ProcessOutcome r)
    {
        string all = r.Stderr + "\n" + r.Stdout;
        if (Regex.IsMatch(all, @"log ?in|logged|sign ?in|authenticat|credential|/login|api key", RegexOptions.IgnoreCase)) return "not signed in";
        if (Regex.IsMatch(all, @"rate|limit|quota|usage", RegexOptions.IgnoreCase)) return "usage limit reached";
        if (Regex.IsMatch(all, @"network|ENOTFOUND|ECONN|offline|timed? ?out", RegexOptions.IgnoreCase)) return "offline";
        var first = all.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault() ?? "";
        return first.Length > 80 ? first[..80] + "…" : first.Length > 0 ? first : $"stopped (code {r.ExitCode})";
    }

    /// <summary>
    /// How to start the program. An npm “.cmd” shim is started through node directly when possible, so no text ever
    /// passes through cmd.exe’s quoting rules; otherwise through cmd.exe with fixed, harmless arguments only.
    /// </summary>
    internal static (string File, string[] Prefix) Launcher(string exe)
    {
        if (!exe.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase) && !exe.EndsWith(".bat", StringComparison.OrdinalIgnoreCase))
            return (exe, Array.Empty<string>());
        string dir = Path.GetDirectoryName(exe)!;
        try
        {
            var m = Regex.Match(File.ReadAllText(exe), @"%(?:~dp0|dp0%)\\?(node_modules\\[^""%\r\n]+?\.(?:c|m)?js)", RegexOptions.IgnoreCase);
            string? node = File.Exists(Path.Combine(dir, "node.exe")) ? Path.Combine(dir, "node.exe") : ProcessRunner.Find("node");
            if (m.Success && node is not null)
            {
                string script = Path.Combine(dir, m.Groups[1].Value);
                if (File.Exists(script)) return (node, new[] { script });
            }
        }
        catch (IOException) { }
        return (Environment.GetEnvironmentVariable("ComSpec") ?? "cmd.exe", new[] { "/d", "/c", exe });
    }

    /// <summary>Turns the helper's answer into a safe file name, or null when it is not one.</summary>
    internal static string? Clean(string answer)
    {
        var line = answer.Replace("\r", "").Split('\n')
            .Select(l => l.Trim())
            .Select(l => Regex.Replace(l, @"^(?:file ?name|name|suggested name|vorschlag)\s*:\s*", "", RegexOptions.IgnoreCase))
            .Select(l => l.Trim().Trim('`', '"', '\'', '“', '”', '‘', '’', '*', '_').Trim())
            .FirstOrDefault(l => l.Length > 0 && !l.StartsWith("```"));
        if (line is null) return null;
        line = Regex.Replace(line, @"\.pdf$", "", RegexOptions.IgnoreCase).Trim();
        line = Regex.Replace(line, @"\s+-\s+", " – ");
        line = Regex.Replace(line, @"\s{2,}", " ");
        if (line.Length < 3 || line.Length > 120) return null;
        if (Regex.IsMatch(line, @"^(I |I'm|Sorry|As an|Here|The document|This document|Unable)", RegexOptions.IgnoreCase)) return null;
        return Converter.SafeName(line.Length > 90 ? line[..90].TrimEnd() : line);
    }
}
