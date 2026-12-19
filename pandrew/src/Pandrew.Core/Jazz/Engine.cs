namespace Pandrew.Core.Jazz;

/// <summary>A rendered stretch of music, with what is playing.</summary>
public sealed record JazzChunk(float[] Interleaved, string Tune, string Section, int Bpm, int SampleRate)
{
    public int Frames => Interleaved.Length / 2;
    public double Seconds => (double)Frames / SampleRate;
}

/// <summary>
/// The Pandrew Trio: an endless, generative hard-bop piano trio. Every chorus is improvised
/// afresh, so the music never repeats exactly. Call <see cref="Next"/> for the next chunk.
/// </summary>
public sealed class JazzEngine
{
    public int SampleRate { get; }
    public bool Vinyl { get; set; }

    private readonly Arranger _arranger;
    private readonly Random _rng;
    private readonly Room _room;
    private readonly Queue<Segment> _queue = new();
    private readonly List<Tune> _setList;
    private int _tuneIndex;
    private float[] _carryL = Array.Empty<float>(), _carryR = Array.Empty<float>();
    private const double TailSeconds = 4.0;
    private const double MasterGain = 1.75;

    public JazzEngine(int sampleRate = 44100, int? seed = null, bool vinyl = true)
    {
        SampleRate = sampleRate;
        Vinyl = vinyl;
        int s = seed ?? Environment.TickCount;
        _rng = new Random(s);
        _arranger = new Arranger(s * 31 + 7);
        _room = new Room(sampleRate);
        _setList = Songbook.All.OrderBy(_ => _rng.Next()).ToList();
    }

    /// <summary>Plays a particular tune next (by title).</summary>
    public void QueueTune(string title)
    {
        var t = Songbook.All.FirstOrDefault(x => x.Title == title);
        if (t is null) return;
        _queue.Clear();
        foreach (var seg in _arranger.Plan(t)) _queue.Enqueue(seg);
    }

    /// <summary>Skips to the start of the next tune.</summary>
    public void SkipTune()
    {
        _queue.Clear();
        _carryL = Array.Empty<float>();
        _carryR = Array.Empty<float>();
    }

    public JazzChunk Next()
    {
        if (_queue.Count == 0)
        {
            var tune = _setList[_tuneIndex++ % _setList.Count];
            foreach (var s in _arranger.Plan(tune)) _queue.Enqueue(s);
        }
        var seg = _queue.Dequeue();
        _arranger.Write(seg);
        return Render(seg);
    }

    private double Swing(Tune t) => Math.Clamp(0.69 - (t.Bpm - 120) * 0.0015, 0.6, 0.68);

    private double BeatToSeconds(double beat, double spb, double swing)
    {
        double whole = Math.Floor(beat + 1e-9);
        double frac = beat - whole;
        if (Math.Abs(frac - 0.5) < 1e-6) frac = swing;
        return (whole + frac) * spb;
    }

    private JazzChunk Render(Segment seg)
    {
        int sr = SampleRate;
        double spb = 60.0 / seg.Tune.Bpm;
        double swing = Swing(seg.Tune);
        int frames = (int)Math.Round(seg.Beats * spb * sr);
        int tail = (int)(TailSeconds * sr);
        var mix = new Mix(frames + tail, sr);

        for (int i = 0; i < _carryL.Length && i < mix.Length; i++)
        {
            mix.L[i] += _carryL[i];
            mix.R[i] += _carryR[i];
        }

        var noteRng = new Random(_rng.Next());
        foreach (var e in seg.Events.OrderBy(e => e.Beat))
        {
            double t0 = BeatToSeconds(e.Beat, spb, swing);
            double t1 = BeatToSeconds(e.Beat + e.Len, spb, swing);
            // Feel: the ride sits on top of the beat, the piano lays back a touch.
            double feel = e.Inst switch
            {
                Inst.Ride or Inst.Crash => -0.004,
                Inst.Bass => -0.002,
                Inst.Piano => 0.007,
                _ => 0,
            };
            double jitter = (noteRng.NextDouble() + noteRng.NextDouble() - 1) * 0.004;
            int start = (int)Math.Round((t0 + feel + jitter) * sr);
            double dur = Math.Max(0.03, t1 - t0);
            switch (e.Inst)
            {
                case Inst.Piano: Instruments.Piano(mix, start, e.Midi, dur, e.Vel, noteRng); break;
                case Inst.Bass: Instruments.Bass(mix, start, e.Midi, dur, e.Vel, noteRng); break;
                case Inst.Ride: Instruments.Ride(mix, start, e.Vel, noteRng); break;
                case Inst.Crash: Instruments.Ride(mix, start, e.Vel, noteRng, crash: true); break;
                case Inst.Chick: Instruments.Chick(mix, start, e.Vel, noteRng); break;
                case Inst.Kick: Instruments.Kick(mix, start, e.Vel, noteRng); break;
                case Inst.Snare: Instruments.Snare(mix, start, e.Vel, noteRng); break;
            }
        }

        // The room is processed only on the part that is final (the first `frames` samples);
        // anything later is carried into the next chunk and processed then.
        _carryL = mix.L.AsSpan(frames).ToArray();
        _carryR = mix.R.AsSpan(frames).ToArray();
        _room.Process(mix.L, mix.R, frames, 0.9f);

        var outBuf = new float[frames * 2];
        var crackle = new Random(noteRng.Next());
        double hiss = 0, pop = 0;
        for (int i = 0; i < frames; i++)
        {
            double l = mix.L[i] * MasterGain, r = mix.R[i] * MasterGain;
            if (Vinyl)
            {
                hiss += 0.05 * ((crackle.NextDouble() * 2 - 1) - hiss);
                if (crackle.NextDouble() < 6.0 / sr) pop = (crackle.NextDouble() * 2 - 1) * 0.035;
                double v = hiss * 0.012 + pop;
                pop *= 0.82;
                l += v; r += v;
            }
            outBuf[2 * i] = (float)SoftClip(l);
            outBuf[2 * i + 1] = (float)SoftClip(r);
        }
        return new JazzChunk(outBuf, seg.Tune.Title, seg.Label, seg.Tune.Bpm, sr);
    }

    private static double SoftClip(double x) => x / Math.Sqrt(1 + x * x * 0.6);
}
