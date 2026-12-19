namespace Pandrew.Core.Jazz;

/// <summary>Chord qualities used by the tunes.</summary>
public enum Quality { Maj7, Dom7, Alt7, Min7, Min6, HalfDim }

/// <summary>A chord: a root pitch class (0 = C) and a quality.</summary>
public readonly record struct Chord(int Root, Quality Quality)
{
    /// <summary>Chord tones as intervals above the root.</summary>
    public int[] Tones => Quality switch
    {
        Quality.Maj7 => new[] { 0, 4, 7, 11 },
        Quality.Dom7 => new[] { 0, 4, 7, 10 },
        Quality.Alt7 => new[] { 0, 4, 10, 1, 3, 8 },
        Quality.Min7 => new[] { 0, 3, 7, 10 },
        Quality.Min6 => new[] { 0, 3, 7, 9 },
        Quality.HalfDim => new[] { 0, 3, 6, 10 },
        _ => new[] { 0, 4, 7 },
    };

    /// <summary>The "guide tones" (third and seventh) that melodies aim for.</summary>
    public int[] GuideTones => Quality switch
    {
        Quality.Maj7 => new[] { 4, 11 },
        Quality.Dom7 or Quality.Alt7 => new[] { 4, 10 },
        Quality.Min6 => new[] { 3, 9 },
        _ => new[] { 3, 10 },
    };

    /// <summary>The scale a soloist would use over this chord.</summary>
    public int[] Scale => Quality switch
    {
        Quality.Maj7 => new[] { 0, 2, 4, 5, 7, 9, 11 },     // Ionian
        Quality.Dom7 => new[] { 0, 2, 4, 5, 7, 9, 10 },     // Mixolydian
        Quality.Alt7 => new[] { 0, 1, 3, 4, 6, 8, 10 },     // altered
        Quality.Min7 => new[] { 0, 2, 3, 5, 7, 9, 10 },     // Dorian
        Quality.Min6 => new[] { 0, 2, 3, 5, 7, 9, 11 },     // melodic minor
        Quality.HalfDim => new[] { 0, 2, 3, 5, 6, 8, 10 },  // Locrian natural 2
        _ => new[] { 0, 2, 4, 5, 7, 9, 11 },
    };

    /// <summary>Two rootless left-hand voicings (Bill Evans "A" and "B" forms), as intervals.</summary>
    public int[][] Voicings => Quality switch
    {
        Quality.Maj7 => new[] { new[] { 4, 7, 11, 14 }, new[] { 11, 14, 16, 19 } },
        Quality.Dom7 => new[] { new[] { 4, 9, 10, 14 }, new[] { 10, 14, 16, 21 } },
        Quality.Alt7 => new[] { new[] { 4, 8, 10, 15 }, new[] { 10, 13, 16, 20 } },
        Quality.Min7 => new[] { new[] { 3, 7, 10, 14 }, new[] { 10, 14, 15, 19 } },
        Quality.Min6 => new[] { new[] { 3, 7, 9, 14 }, new[] { 9, 14, 15, 19 } },
        Quality.HalfDim => new[] { new[] { 3, 6, 10, 14 }, new[] { 10, 14, 15, 18 } },
        _ => new[] { new[] { 4, 7, 11, 14 } },
    };

    public bool HasPitchClass(int midi, int[] set) => set.Contains(Mod12(midi - Root));

    public static int Mod12(int x) => ((x % 12) + 12) % 12;

    private static readonly string[] Names = { "C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B" };

    public override string ToString() => Names[Root] + Quality switch
    {
        Quality.Maj7 => "maj7",
        Quality.Dom7 => "7",
        Quality.Alt7 => "7alt",
        Quality.Min7 => "m7",
        Quality.Min6 => "m6",
        Quality.HalfDim => "m7♭5",
        _ => "",
    };
}

/// <summary>One chord lasting a number of beats.</summary>
public readonly record struct ChordSpan(Chord Chord, double Beats);

/// <summary>A note in a melody, in beats from the start of the chorus.</summary>
public readonly record struct MelodyNote(double Beat, double Length, int Midi, float Velocity = 0.7f);

/// <summary>Pitch helpers.</summary>
public static class Pitch
{
    /// <summary>The nearest MIDI note to <paramref name="near"/> whose pitch class (relative to root) is in the set.</summary>
    public static int Nearest(int near, int root, int[] set)
    {
        for (int d = 0; d < 12; d++)
        {
            if (set.Contains(Chord.Mod12(near + d - root))) return near + d;
            if (set.Contains(Chord.Mod12(near - d - root))) return near - d;
        }
        return near;
    }

    /// <summary>The next note strictly above (dir 1) or below (dir -1) <paramref name="from"/> in the set.</summary>
    public static int Step(int from, int dir, int root, int[] set)
    {
        for (int d = 1; d <= 12; d++)
        {
            int m = from + dir * d;
            if (set.Contains(Chord.Mod12(m - root))) return m;
        }
        return from + dir;
    }

    public static double Frequency(double midi) => 440.0 * Math.Pow(2.0, (midi - 69.0) / 12.0);
}
