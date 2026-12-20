using Pandrew.Core.Audio;
using Pandrew.Core.Jazz;

namespace Pandrew.Core.Tests;

public class JazzTests
{
    [Fact]
    public void Plays_whole_tunes_cleanly()
    {
        var engine = new JazzEngine(seed: 42);
        var seen = new HashSet<string>();
        double total = 0;
        for (int i = 0; i < 40 && seen.Count < 3; i++)
        {
            var c = engine.Next();
            seen.Add(c.Tune);
            total += c.Seconds;
            Assert.All(c.Interleaved, s => Assert.True(float.IsFinite(s)));
            float peak = c.Interleaved.Max(Math.Abs);
            Assert.True(peak < 0.99f, $"{c.Tune} / {c.Section}: peak {peak}");
            if (c.Section != "Ending")
            {
                double rms = Math.Sqrt(c.Interleaved.Average(s => (double)s * s));
                Assert.InRange(rms, 0.02, 0.35);
            }
        }
        Assert.Equal(3, seen.Count);
        Assert.True(total > 120);
    }

    [Fact]
    public void Same_seed_same_music()
    {
        var a = new JazzEngine(seed: 5).Next().Interleaved;
        var b = new JazzEngine(seed: 5).Next().Interleaved;
        Assert.Equal(a, b);
    }

    [Fact]
    public void Writes_a_wav()
    {
        var c = new JazzEngine(seed: 1).Next();
        using var ms = new MemoryStream();
        WavWriter.Write(ms, c.Interleaved, c.SampleRate);
        Assert.Equal(44 + c.Interleaved.Length * 2, ms.Length);
    }

    [Fact]
    public void Chords_follow_the_chart()
    {
        var t = Songbook.PandrewsGroove;
        Assert.Equal("Cm7", t.ChordAt(0).ToString());
        Assert.Equal("Fm7", t.ChordAt(4).ToString());
        Assert.Equal("Gm7♭5", t.ChordAt(12).ToString());
        Assert.Equal("C7alt", t.ChordAt(14).ToString());
        Assert.Equal("Cm7", t.ChordAt(48).ToString());
    }
}

public class TuningTests
{
    /// <summary>Fundamental by autocorrelation, searched within a semitone of the expected pitch.</summary>
    private static double Measure(float[] mono, int sr, double expected)
    {
        int from = sr / 10, n = sr / 2; // skip the attack
        double best = 0, bestLag = 0;
        double lo = sr / (expected * 1.06), hi = sr / (expected / 1.06);
        for (int lag = (int)lo; lag <= (int)hi + 1; lag++)
        {
            double s = 0;
            for (int i = from; i < from + n; i++) s += mono[i] * mono[i + lag];
            if (s > best) { best = s; bestLag = lag; }
        }
        // Parabolic interpolation around the peak.
        double Corr(double lag) { double s = 0; int l = (int)lag; for (int i = from; i < from + n; i++) s += mono[i] * mono[i + l]; return s; }
        double a = Corr(bestLag - 1), b = Corr(bestLag), c = Corr(bestLag + 1);
        double shift = 0.5 * (a - c) / (a - 2 * b + c);
        return sr / (bestLag + shift);
    }

    private static double Cents(double f, double target) => 1200 * Math.Log2(f / target);

    [Theory]
    [InlineData(28)]
    [InlineData(33)]
    [InlineData(40)]
    [InlineData(47)]
    [InlineData(50)]
    public void Bass_is_in_tune(int midi)
    {
        var m = new Mix(44100 * 2, 44100);
        Instruments.Bass(m, 0, midi, 1.5, 0.8f, new Random(1));
        double f = Measure(m.L, 44100, Pitch.Frequency(midi));
        Assert.InRange(Cents(f, Pitch.Frequency(midi)), -3, 3);
    }

    [Theory]
    [InlineData(48)]
    [InlineData(60)]
    [InlineData(72)]
    public void Piano_is_in_tune(int midi)
    {
        var m = new Mix(44100 * 2, 44100);
        Instruments.Piano(m, 0, midi, 1.5, 0.6f, new Random(1));
        double f = Measure(m.L, 44100, Pitch.Frequency(midi));
        Assert.InRange(Cents(f, Pitch.Frequency(midi)), -8, 8);
    }
}
