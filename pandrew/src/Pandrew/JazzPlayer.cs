using System.Collections.Concurrent;
using NAudio.Wave;
using Pandrew.Core.Jazz;

namespace Pandrew;

/// <summary>Plays the Pandrew Trio through the default sound device, rendering ahead on a background thread.</summary>
internal sealed class JazzPlayer : IDisposable
{
    private readonly JazzEngine _engine;
    private readonly BlockingCollection<(int Gen, JazzChunk Chunk)> _queue = new(boundedCapacity: 2);
    private readonly Thread _producer;
    private readonly CancellationTokenSource _stop = new();
    private readonly Provider _provider;
    private WaveOutEvent? _out;
    private volatile int _gen;
    private readonly System.Windows.Forms.Timer _stopTimer = new() { Interval = 90 };

    public string? DeviceError { get; private set; }
    public bool IsPlaying => _out?.PlaybackState == PlaybackState.Playing;

    /// <summary>Raised (on the audio thread) when a new chorus starts.</summary>
    public event Action<JazzChunk>? ChunkStarted;

    public JazzPlayer(float volume, bool vinyl)
    {
        _engine = new JazzEngine(vinyl: vinyl);
        _provider = new Provider(this) { Volume = volume };
        _producer = new Thread(Produce) { IsBackground = true, Name = "Pandrew Trio", Priority = ThreadPriority.AboveNormal };
        _producer.Start();
        _stopTimer.Tick += (_, _) => { _stopTimer.Stop(); _out?.Stop(); };
    }

    public float Volume { get => _provider.Volume; set => _provider.Volume = Math.Clamp(value, 0, 1); }
    public bool Vinyl { get => _engine.Vinyl; set => _engine.Vinyl = value; }

    /// <summary>Seconds into the current chorus and its tempo, for dancing chicks.</summary>
    public (double Seconds, int Bpm) Clock => _provider.Clock;
    internal int Generation => _gen;

    private void Produce()
    {
        try
        {
            int engineGen = 0;
            while (!_stop.IsCancellationRequested)
            {
                int gen = _gen;
                if (gen != engineGen)
                {
                    engineGen = gen;
                    _engine.SkipTune();
                }
                var chunk = _engine.Next();
                if (gen != _gen) continue; // a skip arrived while rendering
                _queue.Add((gen, chunk), _stop.Token); // stale chunks are also dropped by the provider
            }
        }
        catch (OperationCanceledException) { }
        catch (InvalidOperationException) { }
    }

    public void Play()
    {
        try
        {
            _stopTimer.Stop();
            if (_out is null)
            {
                _out = new WaveOutEvent { DesiredLatency = 250, NumberOfBuffers = 3 };
                _out.Init(_provider);
            }
            _provider.FadeIn();
            if (_out.PlaybackState != PlaybackState.Playing) _out.Play();
            DeviceError = null;
        }
        catch (Exception ex)
        {
            DeviceError = "No sound device is available (" + ex.Message + ").";
            _out?.Dispose();
            _out = null;
        }
    }

    /// <summary>Fades out briefly, then stops (which also empties the device buffers, so resuming is clean).</summary>
    public void Pause()
    {
        if (_out?.PlaybackState != PlaybackState.Playing) return;
        _provider.FadeOut();
        _stopTimer.Start();
    }

    public bool Pausing => _stopTimer.Enabled;

    /// <summary>Moves on to the next tune.</summary>
    public void NextTune()
    {
        Interlocked.Increment(ref _gen);
        while (_queue.TryTake(out _)) { }
        _provider.DropCurrent();
    }

    public void Dispose()
    {
        _stop.Cancel();
        _stopTimer.Dispose();
        _out?.Stop();
        _out?.Dispose();
        _queue.CompleteAdding();
    }

    private sealed class Provider : IWaveProvider
    {
        /// <summary>When a chorus becomes audible, published as one object so readers never see a half update.</summary>
        private sealed record Beat(long StartTicks, int Bpm);

        private readonly JazzPlayer _p;
        private JazzChunk? _cur;
        private int _pos;
        private float _gain = 1, _fade = 1, _fadeTarget = 1;
        private volatile bool _drop;
        private Beat? _beat;
        private static readonly double TickHz = System.Diagnostics.Stopwatch.Frequency;

        public Provider(JazzPlayer p) => _p = p;
        public WaveFormat WaveFormat { get; } = WaveFormat.CreateIeeeFloatWaveFormat(44100, 2);
        public float Volume { get; set; } = 0.7f;

        public (double, int) Clock
        {
            get
            {
                var b = Volatile.Read(ref _beat);
                if (b is null) return (0, 120);
                return ((System.Diagnostics.Stopwatch.GetTimestamp() - b.StartTicks) / TickHz, b.Bpm);
            }
        }

        public void FadeIn() { _fade = 0; _fadeTarget = 1; }
        public void FadeOut() => _fadeTarget = 0;
        public void DropCurrent() => _drop = true;

        public int Read(byte[] buffer, int offset, int count)
        {
            var dst = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(buffer.AsSpan(offset, count));
            int i = 0;
            if (_drop) { _cur = null; _drop = false; _fade = 0; }
            while (i < dst.Length)
            {
                if (_cur is null || _pos >= _cur.Interleaved.Length)
                {
                    (int Gen, JazzChunk Chunk) next;
                    do
                    {
                        if (!_p._queue.TryTake(out next))
                        {
                            dst[i..].Clear(); // still rendering: a moment of silence
                            return count;
                        }
                    } while (next.Gen != _p._gen); // a chorus of a tune that was skipped
                    _cur = next.Chunk; _pos = 0;
                    // This chorus will be heard once the audio already queued ahead of it has played.
                    double ahead = 0.25 + (i / 2.0) / _cur.SampleRate;
                    Volatile.Write(ref _beat, new Beat(System.Diagnostics.Stopwatch.GetTimestamp() + (long)(ahead * TickHz), _cur.Bpm));
                    try { _p.ChunkStarted?.Invoke(next.Chunk); } catch { }
                }
                int n = Math.Min(dst.Length - i, _cur.Interleaved.Length - _pos);
                float target = Volume * Volume; // perceptual curve
                float step = 1f / 2205; // 50 ms fades
                for (int k = 0; k < n; k++)
                {
                    _gain += (target - _gain) * 0.0005f;
                    if (_fade < _fadeTarget) _fade = Math.Min(_fadeTarget, _fade + step);
                    else if (_fade > _fadeTarget) _fade = Math.Max(_fadeTarget, _fade - step);
                    dst[i + k] = _cur.Interleaved[_pos + k] * _gain * _fade;
                }
                i += n; _pos += n;
            }
            return count;
        }
    }
}
