namespace Pandrew.Core.Jazz;

/// <summary>How the head (theme) of a tune is made.</summary>
public enum HeadStyle { Written, Riff, Sequence }

/// <summary>An original tune: a chord chart, a tempo and a head.</summary>
public sealed class Tune
{
    public required string Title { get; init; }
    public required int Bpm { get; init; }
    public required int KeyRoot { get; init; }
    public required bool MinorKey { get; init; }
    public required bool Blues { get; init; }
    public required ChordSpan[][] Bars { get; init; }
    public required HeadStyle HeadStyle { get; init; }
    public MelodyNote[] WrittenHead { get; init; } = Array.Empty<MelodyNote>();
    public int HeadSeed { get; init; } = 1;

    public int BarCount => Bars.Length;
    public int Beats => Bars.Length * 4;

    /// <summary>The chord sounding at a beat inside the chorus (wraps around).</summary>
    public Chord ChordAt(double beat)
    {
        double b = ((beat % Beats) + Beats) % Beats;
        int bar = (int)(b / 4);
        double inBar = b - bar * 4;
        double acc = 0;
        foreach (var span in Bars[bar])
        {
            acc += span.Beats;
            if (inBar < acc - 1e-9) return span.Chord;
        }
        return Bars[bar][^1].Chord;
    }

    public Chord Tonic => new(KeyRoot, MinorKey ? Quality.Min6 : Quality.Maj7);
}

/// <summary>The Pandrew Trio's book. All three tunes and heads are original to Pandrew.</summary>
public static class Songbook
{
    private static ChordSpan[] Bar(int root, Quality q) => new[] { new ChordSpan(new Chord(root, q), 4) };
    private static ChordSpan[] Bar(int r1, Quality q1, int r2, Quality q2) =>
        new[] { new ChordSpan(new Chord(r1, q1), 2), new ChordSpan(new Chord(r2, q2), 2) };

    // Pitch classes
    private const int C = 0, Db = 1, D = 2, Eb = 3, E = 4, F = 5, Gb = 6, G = 7, Ab = 8, A = 9, Bb = 10, B = 11;

    public static readonly Tune PandrewsGroove = new()
    {
        Title = "Pandrew’s Groove",
        Bpm = 138,
        KeyRoot = C,
        MinorKey = true,
        Blues = true,
        HeadStyle = HeadStyle.Written,
        Bars = new[]
        {
            Bar(C, Quality.Min7), Bar(F, Quality.Min7), Bar(C, Quality.Min7), Bar(G, Quality.HalfDim, C, Quality.Alt7),
            Bar(F, Quality.Min7), Bar(F, Quality.Min7), Bar(C, Quality.Min7), Bar(C, Quality.Min7),
            Bar(Ab, Quality.Dom7), Bar(G, Quality.Alt7), Bar(C, Quality.Min7, Ab, Quality.Dom7), Bar(D, Quality.HalfDim, G, Quality.Alt7),
        },
        WrittenHead = new MelodyNote[]
        {
            // 1  Cm7 – the riff
            new(0.5, .5, 67), new(1, .5, 70), new(1.5, 1.5, 72, .85f), new(3.5, .5, 75),
            // 2  Fm7 – the answer
            new(4, .5, 75, .8f), new(4.5, .5, 72), new(5, .5, 68), new(5.5, 1.5, 65, .75f),
            // 3  Cm7 – riff again
            new(8.5, .5, 67), new(9, .5, 70), new(9.5, 1.5, 72, .85f), new(11.5, .5, 75),
            // 4  Gm7♭5 C7alt – down the altered scale into F minor
            new(12, .5, 73, .8f), new(12.5, .5, 70), new(13, .5, 67), new(13.5, .5, 65),
            new(14, .5, 64, .75f), new(14.5, .5, 68), new(15, .5, 70), new(15.5, .5, 73, .8f),
            // 5  Fm7
            new(16, 1.5, 72, .85f), new(17.5, .5, 68), new(18, .5, 65), new(18.5, .5, 68), new(19, .5, 72), new(19.5, .5, 75, .8f),
            // 6  Fm7
            new(20, .5, 75, .8f), new(20.5, .5, 72), new(21, .5, 68), new(21.5, 1.5, 65, .75f),
            // 7  Cm7
            new(24.5, .5, 67), new(25, .5, 70), new(25.5, 1.5, 72, .85f), new(27.5, .5, 75),
            // 8  Cm7
            new(28, .5, 74, .8f), new(28.5, .5, 72), new(29, 2.5, 67, .7f),
            // 9  A♭7
            new(32, .5, 75, .85f), new(32.5, .5, 72), new(33, .5, 66), new(33.5, 1, 68), new(34.5, .5, 72), new(35, 1, 75, .8f),
            // 10 G7alt
            new(36, .5, 77, .9f), new(36.5, .5, 75), new(37, .5, 73), new(37.5, .5, 71), new(38, .5, 68), new(38.5, .5, 71), new(39, .5, 70), new(39.5, .5, 71),
            // 11 Cm7 A♭7
            new(40, 2, 72, .85f), new(42, .5, 75), new(42.5, .5, 72), new(43, 1, 66),
            // 12 Dm7♭5 G7alt – turnaround
            new(44, .5, 65), new(44.5, .5, 68), new(45, .5, 72), new(45.5, .5, 74, .8f), new(46, 1, 71, .8f), new(47, .5, 68),
        },
    };

    public static readonly Tune AndrewsMood = new()
    {
        Title = "Andrew’s Mood",
        Bpm = 126,
        KeyRoot = F,
        MinorKey = true,
        Blues = false,
        HeadStyle = HeadStyle.Sequence,
        HeadSeed = 7,
        Bars = new[]
        {
            Bar(F, Quality.Min7), Bar(F, Quality.Min7), Bar(Bb, Quality.Min7), Bar(Eb, Quality.Dom7),
            Bar(Ab, Quality.Maj7), Bar(Db, Quality.Maj7), Bar(G, Quality.HalfDim), Bar(C, Quality.Alt7),
            Bar(F, Quality.Min7), Bar(F, Quality.Min7), Bar(Bb, Quality.Min7), Bar(Eb, Quality.Dom7),
            Bar(Ab, Quality.Maj7), Bar(Db, Quality.Maj7), Bar(G, Quality.HalfDim, C, Quality.Alt7), Bar(F, Quality.Min6, C, Quality.Alt7),
        },
    };

    public static readonly Tune DrewLightly = new()
    {
        Title = "Drew Lightly",
        Bpm = 168,
        KeyRoot = Bb,
        MinorKey = false,
        Blues = true,
        HeadStyle = HeadStyle.Riff,
        HeadSeed = 11,
        Bars = new[]
        {
            Bar(Bb, Quality.Dom7), Bar(Eb, Quality.Dom7), Bar(Bb, Quality.Dom7), Bar(F, Quality.Min7, Bb, Quality.Dom7),
            Bar(Eb, Quality.Dom7), Bar(Eb, Quality.Dom7), Bar(Bb, Quality.Dom7), Bar(D, Quality.Min7, G, Quality.Alt7),
            Bar(C, Quality.Min7), Bar(F, Quality.Dom7), Bar(Bb, Quality.Dom7, G, Quality.Alt7), Bar(C, Quality.Min7, F, Quality.Dom7),
        },
    };

    public static IReadOnlyList<Tune> All { get; } = new[] { PandrewsGroove, AndrewsMood, DrewLightly };
}
