namespace Pandrew.Core.Jazz;

/// <summary>A stereo float buffer that instruments add into.</summary>
internal sealed class Mix
{
    public readonly float[] L;
    public readonly float[] R;
    public readonly int SampleRate;

    public Mix(int length, int sampleRate)
    {
        L = new float[length];
        R = new float[length];
        SampleRate = sampleRate;
    }

    public int Length => L.Length;

    /// <summary>Adds a mono signal at a pan position (-1 left … +1 right), clipped to the buffer.</summary>
    public void AddMono(int start, ReadOnlySpan<float> signal, double pan)
    {
        double p = Math.Clamp(pan, -1, 1);
        float gl = (float)Math.Sqrt(0.5 * (1 - p));
        float gr = (float)Math.Sqrt(0.5 * (1 + p));
        int from = Math.Max(0, -start);
        int to = Math.Min(signal.Length, Length - start);
        for (int i = from; i < to; i++)
        {
            float s = signal[i];
            L[start + i] += s * gl;
            R[start + i] += s * gr;
        }
    }
}

/// <summary>RBJ-cookbook biquad filter.</summary>
internal struct Biquad
{
    private double _b0, _b1, _b2, _a1, _a2, _x1, _x2, _y1, _y2;

    public static Biquad BandPass(double f, double q, int sr) => Make(f, q, sr, 0);
    public static Biquad HighPass(double f, double q, int sr) => Make(f, q, sr, 1);
    public static Biquad LowPass(double f, double q, int sr) => Make(f, q, sr, 2);

    private static Biquad Make(double f, double q, int sr, int kind)
    {
        f = Math.Min(f, sr * 0.45);
        double w = 2 * Math.PI * f / sr, cos = Math.Cos(w), alpha = Math.Sin(w) / (2 * q);
        double b0, b1, b2, a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
        switch (kind)
        {
            case 0: b0 = alpha; b1 = 0; b2 = -alpha; break;
            case 1: b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2; break;
            default: b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2; break;
        }
        return new Biquad { _b0 = b0 / a0, _b1 = b1 / a0, _b2 = b2 / a0, _a1 = a1 / a0, _a2 = a2 / a0 };
    }

    public double Process(double x)
    {
        double y = _b0 * x + _b1 * _x1 + _b2 * _x2 - _a1 * _y1 - _a2 * _y2;
        _x2 = _x1; _x1 = x; _y2 = _y1; _y1 = y;
        return y;
    }
}

/// <summary>The trio's instruments, synthesised from scratch (no samples).</summary>
internal static class Instruments
{
    /// <summary>Acoustic-ish piano: inharmonic partials, two detuned strings, two-stage decay, hammer noise.</summary>
    public static void Piano(Mix m, int start, double midi, double durSec, float vel, Random rng)
    {
        int sr = m.SampleRate;
        double f = Pitch.Frequency(midi);
        int partials = Math.Clamp((int)(7500 / f), 1, 12);
        double inharm = 0.00022;
        double t1 = Math.Clamp(3.6 * Math.Sqrt(261.6 / f), 0.6, 6.5);
        int off = Math.Max(1, (int)(durSec * sr));
        int total = off + (int)(0.45 * sr);
        total = Math.Min(total, (int)(t1 * 2.2 * sr) + (int)(0.45 * sr));
        if (total <= off) off = total - 1;
        var buf = new float[total];

        double tilt = 2.1 - 1.3 * vel;              // softer = darker
        double norm = 0;
        for (int k = 1; k <= partials; k++) norm += Math.Pow(k, -tilt);
        double scale = 0.16 * vel * (0.55 + 0.6 * vel) / Math.Sqrt(norm);

        int attack = (int)(0.0015 * sr);
        double relK = Math.Exp(-1.0 / (0.075 * sr));

        for (int k = 1; k <= partials; k++)
        {
            double fk = k * f * Math.Sqrt(1 + inharm * k * k);
            if (fk > sr * 0.45) break;
            double amp = scale * Math.Pow(k, -tilt);
            double tk = t1 / (1 + 0.55 * (k - 1));
            double fastK = Math.Exp(-1.0 / (0.16 * tk * sr));
            double slowK = Math.Exp(-1.0 / (tk * sr));
            for (int s = 0; s < 2; s++)
            {
                double detune = s == 0 ? 0.99985 : 1.00015;
                double w = 2 * Math.PI * fk * detune / sr;
                double c2 = 2 * Math.Cos(w);
                double phase = rng.NextDouble() * 2 * Math.PI;
                double y1 = Math.Sin(phase), y2 = Math.Sin(phase - w);
                double fast = 0.55 * amp * 0.5, slow = 0.45 * amp * 0.5, rel = 1;
                for (int i = 0; i < total; i++)
                {
                    double y = c2 * y1 - y2;
                    y2 = y1; y1 = y;
                    double a = (fast + slow) * rel;
                    if (i < attack) a *= (double)i / attack;
                    buf[i] += (float)(y * a);
                    fast *= fastK; slow *= slowK;
                    if (i >= off) rel *= relK;
                }
            }
        }

        // Hammer thump.
        var lp = Biquad.LowPass(Math.Min(6000, f * 6), 0.7, sr);
        double hammer = 0.05 * vel * scale / 0.16, hk = Math.Exp(-1.0 / (0.005 * sr));
        for (int i = 0; i < Math.Min(total, sr / 20); i++)
        {
            buf[i] += (float)(lp.Process(rng.NextDouble() * 2 - 1) * hammer);
            hammer *= hk;
        }

        m.AddMono(start, buf, Math.Clamp((midi - 62) / 40.0, -0.55, 0.55));
    }

    /// <summary>Upright bass: Karplus–Strong plucked string plus a warm fundamental.</summary>
    public static void Bass(Mix m, int start, double midi, double durSec, float vel, Random rng)
    {
        int sr = m.SampleRate;
        double f = Pitch.Frequency(midi);
        double period = sr / f;
        // The loop reads line[idx] (n samples old) and line[idx+1] (n-1 old): its delay is n - 0.5 + allpass.
        int n = (int)Math.Floor(period + 0.5);
        double frac = period + 0.5 - n;
        if (frac < 0.1) { n--; frac += 1; }
        double c = (1 - frac) / (1 + frac);

        int off = Math.Max(1, (int)(durSec * sr));
        int total = off + (int)(0.12 * sr);
        var buf = new float[total];
        var line = new double[n];

        // Excitation: a finger pluck — a smooth hump plus a little filtered noise.
        double lpState = 0, lpA = 0.25 + 0.35 * vel;
        double mean = 0;
        for (int j = 0; j < n; j++)
        {
            lpState += lpA * ((rng.NextDouble() * 2 - 1) - lpState);
            line[j] = 0.75 * Math.Sin(Math.PI * j / n) + 0.35 * lpState;
            mean += line[j];
        }
        mean /= n;
        for (int j = 0; j < n; j++) line[j] -= mean;

        double sustainLoss = Math.Pow(0.001, 1.0 / (f * 2.2));
        double releaseLoss = Math.Pow(0.001, 1.0 / (f * 0.07));
        double apX = 0, apY = 0;
        int idx = 0;
        var tone = Biquad.LowPass(1100, 0.6, sr);
        double w = 2 * Math.PI * f / sr;
        double fund = 0.32, fundK = Math.Exp(-1.0 / (0.7 * sr)), rel = 1, relK = Math.Exp(-1.0 / (0.035 * sr));
        double gain = 0.42 * vel;
        for (int i = 0; i < total; i++)
        {
            double cur = line[idx];
            double next = line[(idx + 1) % n];
            double loss = i < off ? sustainLoss : releaseLoss;
            double avg = loss * 0.5 * (cur + next);
            double ap = c * avg + apX - c * apY;
            apX = avg; apY = ap;
            line[idx] = ap;
            idx = (idx + 1) % n;

            double body = Math.Sin(w * i) * fund;
            fund *= fundK;
            if (i >= off) rel *= relK;
            double attack = i < 40 ? i / 40.0 : 1;
            buf[i] = (float)((tone.Process(cur) + body * rel) * gain * attack);
        }
        m.AddMono(start, buf, -0.12);
    }

    private static float[] Noise(int length, Random rng)
    {
        var a = new float[length];
        for (int i = 0; i < length; i++) a[i] = (float)(rng.NextDouble() * 2 - 1);
        return a;
    }

    private static readonly double[] RidePartials = { 2730, 3460, 4170, 5530, 6640, 7870, 9120 };

    /// <summary>Ride cymbal: a metallic ping over a long, airy wash.</summary>
    public static void Ride(Mix m, int start, float vel, Random rng, bool crash = false)
    {
        int sr = m.SampleRate;
        double washTau = crash ? 1.6 : 0.65;
        int total = (int)((crash ? 3.5 : 1.6) * sr);
        var buf = new float[total];
        var noise = Noise(total, rng);
        var bp = Biquad.BandPass(crash ? 5500 : 7200, 0.55, sr);
        var hp = Biquad.HighPass(3000, 0.7, sr);
        double wash = (crash ? 0.11 : 0.06) * vel, washK = Math.Exp(-1.0 / (washTau * sr));
        double ping = 0.018 * vel, pingK = Math.Exp(-1.0 / (0.22 * sr));
        var ph = RidePartials.Select(_ => rng.NextDouble() * 6.283).ToArray();
        for (int i = 0; i < total; i++)
        {
            double nz = hp.Process(bp.Process(noise[i]));
            double metal = 0;
            if (ping > 3e-4 * vel)
                for (int k = 0; k < RidePartials.Length; k++)
                    metal += Math.Sin(ph[k] + 2 * Math.PI * RidePartials[k] * i / sr);
            double att = i < 60 ? i / 60.0 : 1;
            buf[i] = (float)((nz * wash * 2.2 + metal * ping) * att);
            wash *= washK; ping *= pingK;
        }
        // Stick tick.
        for (int i = 0; i < Math.Min(total, 90); i++) buf[i] += (float)(noise[i] * 0.05 * vel * (1 - i / 90.0));
        m.AddMono(start, buf, 0.35);
    }

    /// <summary>Hi-hat played with the foot on 2 and 4 – the "chick".</summary>
    public static void Chick(Mix m, int start, float vel, Random rng)
    {
        int sr = m.SampleRate;
        int total = (int)(0.12 * sr);
        var buf = Noise(total, rng);
        var bp = Biquad.BandPass(7600, 1.1, sr);
        var hp = Biquad.HighPass(5000, 0.7, sr);
        double a = 0.22 * vel, k = Math.Exp(-1.0 / (0.022 * sr));
        for (int i = 0; i < total; i++)
        {
            double att = i < 30 ? i / 30.0 : 1;
            buf[i] = (float)(hp.Process(bp.Process(buf[i])) * a * att);
            a *= k;
        }
        m.AddMono(start, buf, 0.25);
    }

    /// <summary>Bass drum, "feathered" softly on every beat.</summary>
    public static void Kick(Mix m, int start, float vel, Random rng)
    {
        int sr = m.SampleRate;
        int total = (int)(0.35 * sr);
        var buf = new float[total];
        double phase = 0, a = 0.55 * vel, k = Math.Exp(-1.0 / (0.13 * sr));
        for (int i = 0; i < total; i++)
        {
            double t = (double)i / sr;
            double f = 48 + 40 * Math.Exp(-t / 0.035);
            phase += 2 * Math.PI * f / sr;
            double att = i < 25 ? i / 25.0 : 1;
            buf[i] = (float)(Math.Sin(phase) * a * att);
            a *= k;
        }
        m.AddMono(start, buf, 0);
    }

    /// <summary>Snare: ghost notes and comping accents.</summary>
    public static void Snare(Mix m, int start, float vel, Random rng)
    {
        int sr = m.SampleRate;
        int total = (int)(0.3 * sr);
        var buf = Noise(total, rng);
        var bp = Biquad.BandPass(2600, 0.8, sr);
        double a = 0.34 * vel, k = Math.Exp(-1.0 / (0.075 * sr));
        double t = 0.22 * vel, tk = Math.Exp(-1.0 / (0.05 * sr));
        for (int i = 0; i < total; i++)
        {
            double att = i < 20 ? i / 20.0 : 1;
            buf[i] = (float)((bp.Process(buf[i]) * a + Math.Sin(2 * Math.PI * 186 * i / sr) * t) * att);
            a *= k; t *= tk;
        }
        m.AddMono(start, buf, -0.08);
    }
}

/// <summary>A small Freeverb-style room, run continuously across chunks.</summary>
internal sealed class Room
{
    private sealed class Comb
    {
        private readonly float[] _buf; private int _i; private float _store;
        public Comb(int n) => _buf = new float[n];
        public float Process(float x, float fb, float damp)
        {
            float y = _buf[_i];
            _store = y * (1 - damp) + _store * damp;
            _buf[_i] = x + _store * fb;
            if (++_i >= _buf.Length) _i = 0;
            return y;
        }
    }

    private sealed class AllPass
    {
        private readonly float[] _buf; private int _i;
        public AllPass(int n) => _buf = new float[n];
        public float Process(float x)
        {
            float b = _buf[_i];
            float y = -x + b;
            _buf[_i] = x + b * 0.5f;
            if (++_i >= _buf.Length) _i = 0;
            return y;
        }
    }

    private readonly Comb[] _cl, _cr;
    private readonly AllPass[] _al, _ar;

    public Room(int sr)
    {
        double s = sr / 44100.0;
        int[] combs = { 1116, 1188, 1277, 1356, 1422, 1491 };
        _cl = combs.Select(n => new Comb((int)(n * s))).ToArray();
        _cr = combs.Select(n => new Comb((int)((n + 23) * s))).ToArray();
        _al = new[] { new AllPass((int)(556 * s)), new AllPass((int)(441 * s)) };
        _ar = new[] { new AllPass((int)(579 * s)), new AllPass((int)(464 * s)) };
    }

    public void Process(float[] l, float[] r, int count, float wet)
    {
        for (int i = 0; i < count; i++)
        {
            float input = (l[i] + r[i]) * 0.5f * 0.1f;
            float ol = 0, or = 0;
            foreach (var c in _cl) ol += c.Process(input, 0.79f, 0.32f);
            foreach (var c in _cr) or += c.Process(input, 0.79f, 0.32f);
            foreach (var a in _al) ol = a.Process(ol);
            foreach (var a in _ar) or = a.Process(or);
            l[i] += ol * wet;
            r[i] += or * wet;
        }
    }
}
