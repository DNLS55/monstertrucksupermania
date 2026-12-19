using System.Collections.Concurrent;
using NAudio.Wave;
using Pandrew.Core.Jazz;

namespace Pandrew;

/// <summary>Plays the Pandrew Trio through the default sound device, rendering ahead on a background thread.</summary>
internal sealed class JazzPlayer : IDisposable
{
    private readonly JazzEngine _engine;
    private readonly BlockingCollection<JazzChunk> _queue = new(boundedCapacity: 2);
    private readonly Thread _producer;
    private readonly CancellationTokenSource _stop = new();
    private readonly Provider _provider;
    private WaveOutEvent? _out;
    private volatile bool _skip;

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
    }

    public float Volume { get => _provider.Volume; set => _provider.Volume = Math.Clamp(value, 0, 1); }
    public bool Vinyl { get => _engine.Vinyl; set => _engine.Vinyl = value; }

    /// <summary>Seconds into the current chorus and its tempo, for dancing chicks.</summary>
    public (double Seconds, int Bpm) Clock => _provider.Clock;

    private void Produce()
    {
        try
        {
            while (!_stop.IsCancellationRequested)
            {
                if (_skip)
                {
                    _skip = false;
                    _engine.SkipTune();
                }
                var chunk = _engine.Next();
                if (_skip) continue; // a skip arrived while rendering: drop the old tune's chorus
                _queue.Add(chunk, _stop.Token);
            }
        }
        catch (OperationCanceledException) { }
        catch (InvalidOperationException) { }
    }

    public void Play()
    {
        try
        {
            if (_out is null)
            {
                _out = new WaveOutEvent { DesiredLatency = 250, NumberOfBuffers = 3 };
                _out.Init(_provider);
            }
            _provider.FadeIn();
            _out.Play();
            DeviceError = null;
        }
        catch (Exception ex)
        {
            DeviceError = "No sound device is available (" + ex.Message + ").";
            _out?.Dispose();
            _out = null;
        }
    }

    public void Pause() => _out?.Pause();

    /// <summary>Moves on to the next tune.</summary>
    public void NextTune()
    {
        _skip = true;
        while (_queue.TryTake(out _)) { }
        _provider.DropCurrent();
    }

    public void Dispose()
    {
        _stop.Cancel();
        _out?.Stop();
        _out?.Dispose();
        _queue.CompleteAdding();
    }

    private sealed class Provider : IWaveProvider
    {
        private readonly JazzPlayer _p;
        private JazzChunk? _cur;
        private int _pos;
        private float _gain = 1, _fade = 1;
        private volatile bool _drop;

        public Provider(JazzPlayer p) => _p = p;
        public WaveFormat WaveFormat { get; } = WaveFormat.CreateIeeeFloatWaveFormat(44100, 2);
        public float Volume { get; set; } = 0.7f;
        public (double, int) Clock => _cur is null ? (0, 120) : (_pos / 2.0 / _cur.SampleRate, _cur.Bpm);

        public void FadeIn() => _fade = 0;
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
                    if (!_p._queue.TryTake(out var next))
                    {
                        dst[i..].Clear(); // still rendering: a moment of silence
                        return count;
                    }
                    _cur = next; _pos = 0;
                    try { _p.ChunkStarted?.Invoke(next); } catch { }
                }
                int n = Math.Min(dst.Length - i, _cur.Interleaved.Length - _pos);
                float target = Volume * Volume; // perceptual curve
                for (int k = 0; k < n; k++)
                {
                    _gain += (target - _gain) * 0.0005f;
                    if (_fade < 1) _fade = Math.Min(1, _fade + 1f / 22050);
                    dst[i + k] = _cur.Interleaved[_pos + k] * _gain * _fade;
                }
                i += n; _pos += n;
            }
            return count;
        }
    }
}
