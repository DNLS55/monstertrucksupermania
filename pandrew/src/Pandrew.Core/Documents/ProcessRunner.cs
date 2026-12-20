using System.Diagnostics;
using System.Text;

namespace Pandrew.Core.Documents;

public sealed record ProcessOutcome(int ExitCode, string Stdout, string Stderr, bool TimedOut);

/// <summary>Runs a helper program without a window and with a time limit.</summary>
public static class ProcessRunner
{
    public static ProcessOutcome Run(string file, IEnumerable<string> args, string? stdin = null, string? workingDir = null,
        TimeSpan? timeout = null, CancellationToken ct = default, IEnumerable<string>? removeEnv = null, string? rawArguments = null)
    {
        var psi = new ProcessStartInfo(file)
        {
            Arguments = rawArguments ?? "",
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
            WorkingDirectory = workingDir ?? Path.GetTempPath(),
        };
        if (rawArguments is null) foreach (var a in args) psi.ArgumentList.Add(a);
        if (removeEnv is not null)
            foreach (var name in removeEnv) psi.Environment.Remove(name);

        using var p = new Process { StartInfo = psi };
        var stdout = new StringBuilder();
        var stderr = new StringBuilder();
        p.OutputDataReceived += (_, e) => { if (e.Data is not null) lock (stdout) stdout.AppendLine(e.Data); };
        p.ErrorDataReceived += (_, e) => { if (e.Data is not null) lock (stderr) stderr.AppendLine(e.Data); };
        p.Start();
        p.BeginOutputReadLine();
        p.BeginErrorReadLine();
        // Written in the background: a program that never reads its input must not stop the time limit or Cancel.
        var feeding = Task.Run(() =>
        {
            try
            {
                if (stdin is not null)
                {
                    var bytes = new UTF8Encoding(false).GetBytes(stdin);
                    p.StandardInput.BaseStream.Write(bytes);
                    p.StandardInput.BaseStream.Flush();
                }
                p.StandardInput.Close();
            }
            catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException) { /* it closed its input early */ }
        });

        var limit = timeout ?? TimeSpan.FromMinutes(2);
        var sw = Stopwatch.StartNew();
        bool timedOut = false;
        while (!p.WaitForExit(100))
        {
            if (ct.IsCancellationRequested || sw.Elapsed > limit)
            {
                timedOut = !ct.IsCancellationRequested;
                try { p.Kill(entireProcessTree: true); } catch { }
                p.WaitForExit(2000);
                ct.ThrowIfCancellationRequested();
                break;
            }
        }
        if (!timedOut) p.WaitForExit(); // flush the output readers
        feeding.Wait(1000);
        lock (stdout) lock (stderr)
            return new ProcessOutcome(timedOut ? -1 : p.ExitCode, stdout.ToString(), stderr.ToString(), timedOut);
    }

    /// <summary>Finds a program on PATH (with Windows' executable extensions) or at one of the given places.</summary>
    public static string? Find(string name, params string[] alsoLookAt)
    {
        foreach (var c in alsoLookAt)
            if (!string.IsNullOrWhiteSpace(c) && File.Exists(c)) return c;
        var exts = OperatingSystem.IsWindows()
            ? (Environment.GetEnvironmentVariable("PATHEXT") ?? ".EXE;.CMD;.BAT").Split(';', StringSplitOptions.RemoveEmptyEntries)
            : new[] { "" };
        foreach (var dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            foreach (var ext in exts)
            {
                try
                {
                    string full = Path.Combine(dir.Trim('"'), name + ext.ToLowerInvariant());
                    if (File.Exists(full)) return full;
                }
                catch (ArgumentException) { }
            }
        }
        return null;
    }
}
