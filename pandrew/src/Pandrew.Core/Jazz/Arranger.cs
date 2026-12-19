namespace Pandrew.Core.Jazz;

internal enum Inst { Piano, Bass, Ride, Crash, Chick, Kick, Snare }

/// <summary>A note event in beats from the start of its segment.</summary>
internal readonly record struct Ev(Inst Inst, double Beat, double Len, int Midi, float Vel);

internal enum SegmentKind { Intro, Head, Solo, Ending }

/// <summary>One stretch of music the engine renders at a time (usually one chorus).</summary>
internal sealed class Segment
{
    public required Tune Tune { get; init; }
    public required SegmentKind Kind { get; init; }
    public required int Index { get; init; }
    public required int Of { get; init; }
    public required bool LastBeforeEnding { get; init; }
    public required double Beats { get; init; }
    public required double ChordOffset { get; init; }
    public List<Ev> Events { get; } = new();

    public Chord ChordAt(double beat) => Kind == SegmentKind.Ending ? Tune.Tonic : Tune.ChordAt(beat + ChordOffset);

    public string Label => Kind switch
    {
        SegmentKind.Intro => "Intro",
        SegmentKind.Head when Of > 0 => Index == 0 ? "The head" : "The head, once more",
        SegmentKind.Head => "Head out",
        SegmentKind.Solo => $"Piano solo, chorus {Index + 1} of {Of}",
        _ => "Ending",
    };
}

/// <summary>Writes the parts: walking bass, ride-cymbal time, comping, heads and improvised solos.</summary>
internal sealed class Arranger
{
    private readonly Random _rng;
    private int _lastBass = 38;
    private int _lastSolo = 72;
    private int[] _lastVoicing = { 52, 56, 59, 62 };
    private readonly Dictionary<Tune, List<MelodyNote>> _heads = new();

    public Arranger(int seed) => _rng = new Random(seed);

    private double R => _rng.NextDouble();
    private T Pick<T>(params T[] items) => items[_rng.Next(items.Length)];

    /// <summary>The running order for one performance of a tune.</summary>
    public List<Segment> Plan(Tune tune)
    {
        var list = new List<Segment>();
        int headChoruses = tune.BarCount <= 12 ? 2 : 1;
        int solos = tune.BarCount <= 12 ? 3 + _rng.Next(2) : 2;
        list.Add(new Segment { Tune = tune, Kind = SegmentKind.Intro, Index = 0, Of = 1, LastBeforeEnding = false, Beats = 16, ChordOffset = tune.Beats - 16 });
        for (int i = 0; i < headChoruses; i++)
            list.Add(new Segment { Tune = tune, Kind = SegmentKind.Head, Index = i, Of = 1, LastBeforeEnding = false, Beats = tune.Beats, ChordOffset = 0 });
        for (int i = 0; i < solos; i++)
            list.Add(new Segment { Tune = tune, Kind = SegmentKind.Solo, Index = i, Of = solos, LastBeforeEnding = false, Beats = tune.Beats, ChordOffset = 0 });
        for (int i = 0; i < headChoruses; i++)
            list.Add(new Segment { Tune = tune, Kind = SegmentKind.Head, Index = i, Of = 0, LastBeforeEnding = i == headChoruses - 1, Beats = tune.Beats, ChordOffset = 0 });
        list.Add(new Segment { Tune = tune, Kind = SegmentKind.Ending, Index = 0, Of = 1, LastBeforeEnding = false, Beats = 12, ChordOffset = 0 });
        return list;
    }

    public void Write(Segment seg)
    {
        if (seg.Kind == SegmentKind.Ending) { WriteEnding(seg); return; }
        Drums(seg);
        if (seg.Kind == SegmentKind.Intro) BassTwoFeel(seg); else BassWalk(seg);
        Comp(seg);
        if (seg.Kind == SegmentKind.Head) Head(seg);
        if (seg.Kind == SegmentKind.Solo) Solo(seg);
    }

    // ───────────────────────── drums ─────────────────────────

    private void Drums(Segment seg)
    {
        int bars = (int)(seg.Beats / 4);
        float level = seg.Kind == SegmentKind.Intro ? 0.7f : seg.Kind == SegmentKind.Solo ? 0.9f + 0.05f * seg.Index : 0.9f;
        for (int bar = 0; bar < bars; bar++)
        {
            double b0 = bar * 4;
            bool lastBar = bar == bars - 1;
            bool fill = lastBar && seg.Kind != SegmentKind.Intro;
            // Ride: "ding, ding-a-ding".
            foreach (var (pos, v) in new[] { (0.0, .62f), (1.0, .78f), (1.5, .45f), (2.0, .62f), (3.0, .78f), (3.5, .45f) })
            {
                if (fill && pos >= 3) continue;
                if (pos % 1 != 0 && R < 0.06) continue;
                seg.Events.Add(new Ev(Inst.Ride, b0 + pos, 0, 0, level * (v + (float)(R * 0.08))));
            }
            if (R < 0.07 && !fill) seg.Events.Add(new Ev(Inst.Ride, b0 + 0.5, 0, 0, level * 0.4f));
            // Hi-hat foot on 2 and 4.
            seg.Events.Add(new Ev(Inst.Chick, b0 + 1, 0, 0, 0.75f));
            seg.Events.Add(new Ev(Inst.Chick, b0 + 3, 0, 0, 0.75f));
            // Feathered bass drum.
            for (int beat = 0; beat < 4; beat++) seg.Events.Add(new Ev(Inst.Kick, b0 + beat, 0, 0, 0.17f));
            // Snare comping on the swung off-beats.
            if (seg.Kind != SegmentKind.Intro)
            {
                for (int beat = 0; beat < (fill ? 3 : 4); beat++)
                {
                    double r = R;
                    double density = seg.Kind == SegmentKind.Solo ? 0.13 + 0.04 * seg.Index : 0.1;
                    if (r < 0.035) seg.Events.Add(new Ev(Inst.Snare, b0 + beat + 0.5, 0, 0, 0.55f));
                    else if (r < density) seg.Events.Add(new Ev(Inst.Snare, b0 + beat + 0.5, 0, 0, 0.18f + (float)(R * 0.12)));
                }
            }
            if (fill)
            {
                // Triplet fill into the next chorus.
                seg.Events.Add(new Ev(Inst.Snare, b0 + 3, 0, 0, 0.45f));
                seg.Events.Add(new Ev(Inst.Snare, b0 + 3 + 1.0 / 3, 0, 0, 0.55f));
                seg.Events.Add(new Ev(Inst.Snare, b0 + 3 + 2.0 / 3, 0, 0, 0.7f));
                seg.Events.Add(new Ev(Inst.Kick, b0 + 3 + 2.0 / 3, 0, 0, 0.45f));
            }
            else if (bar % 4 == 3 && R < 0.3)
            {
                seg.Events.Add(new Ev(Inst.Snare, b0 + 3.5, 0, 0, 0.5f));
            }
        }
        // Accent the top of a new section.
        bool newSection = seg.Kind == SegmentKind.Head && seg.Index == 0 || seg.Kind == SegmentKind.Solo && seg.Index == 0 || seg.Kind == SegmentKind.Head && seg.Of == 0 && seg.Index == 0;
        if (newSection || seg.Kind == SegmentKind.Solo)
        {
            seg.Events.Add(new Ev(Inst.Crash, 0, 0, 0, newSection ? 0.8f : 0.5f));
            seg.Events.Add(new Ev(Inst.Kick, 0, 0, 0, 0.5f));
        }
    }

    // ───────────────────────── bass ─────────────────────────

    private const int BassLow = 28, BassHigh = 50;

    private static int Near(int target, int pc)
    {
        int best = target;
        int bestD = int.MaxValue;
        for (int m = BassLow - 12; m <= BassHigh + 12; m++)
        {
            if (Chord.Mod12(m) != Chord.Mod12(pc)) continue;
            int d = Math.Abs(m - target);
            if (d < bestD) { bestD = d; best = m; }
        }
        return best;
    }

    private static int Fit(int m)
    {
        while (m < BassLow) m += 12;
        while (m > BassHigh) m -= 12;
        return m;
    }

    private void BassWalk(Segment seg)
    {
        int beats = (int)seg.Beats;
        int prev = _lastBass;
        for (int b = 0; b < beats; b++)
        {
            var chord = seg.ChordAt(b);
            var next = seg.ChordAt(b + 1);
            bool change = b == 0 || seg.ChordAt(b - 1) != chord || b % 4 == 0;
            bool nextChange = next != chord || (b + 1) % 4 == 0;
            int note;
            if (change)
            {
                int root = Near(prev, chord.Root);
                note = R < 0.9 ? root : Near(prev, chord.Root + (chord.Quality is Quality.Min7 or Quality.Min6 or Quality.HalfDim ? 3 : 4));
            }
            else if (nextChange)
            {
                int target = Near(prev, next.Root);
                double r = R;
                if (r < 0.38) note = target - 1;
                else if (r < 0.66) note = target + 1;
                else if (r < 0.84) note = Near(prev, next.Root + 7);
                else note = Pitch.Step(prev, target > prev ? 1 : -1, chord.Root, chord.Scale);
                if (note == prev) note = target + (target > prev ? -1 : 1);
            }
            else
            {
                int target = Near(prev, next.Root);
                int dir = target > prev ? 1 : target < prev ? -1 : (R < 0.5 ? 1 : -1);
                if (Math.Abs(target - prev) <= 2) dir = -dir;
                note = R < 0.55
                    ? Pitch.Step(prev, dir, chord.Root, chord.Scale)
                    : Pitch.Step(prev, dir, chord.Root, chord.Tones.Take(4).ToArray());
            }
            note = Fit(note);
            float vel = 0.78f + (b % 2 == 0 ? 0.04f : 0f) + (float)(R * 0.1 - 0.05);
            seg.Events.Add(new Ev(Inst.Bass, b, 0.92, note, vel));
            if (R < 0.06 && b > 0)
                seg.Events.Add(new Ev(Inst.Bass, b - 1.0 / 3, 0.12, prev, 0.35f)); // dead-note skip
            prev = note;
        }
        _lastBass = prev;
    }

    private void BassTwoFeel(Segment seg)
    {
        int bars = (int)(seg.Beats / 4);
        int prev = _lastBass;
        for (int bar = 0; bar < bars; bar++)
        {
            var c1 = seg.ChordAt(bar * 4);
            var c2 = seg.ChordAt(bar * 4 + 2);
            int n1 = Fit(Near(prev, c1.Root));
            int n2 = c2 != c1 ? Fit(Near(n1, c2.Root)) : Fit(Near(n1, c1.Root + 7));
            seg.Events.Add(new Ev(Inst.Bass, bar * 4, 1.85, n1, 0.8f));
            seg.Events.Add(new Ev(Inst.Bass, bar * 4 + 2, 1.85, n2, 0.74f));
            prev = n2;
        }
        _lastBass = prev;
    }

    // ───────────────────────── piano comping ─────────────────────────

    private static readonly (double At, double Len)[][] CompPatterns =
    {
        new[] { (0.0, 1.0), (1.5, 0.5) },           // Charleston
        new[] { (1.5, 0.5), (3.0, 0.7) },
        new[] { (0.0, 2.6) },
        new[] { (1.0, 0.5), (2.5, 1.2) },
        new[] { (3.5, 1.4) },                       // push into the next bar
        new[] { (0.0, 0.5), (2.0, 0.5), (3.5, 0.9) },
        new[] { (0.5, 0.4), (2.5, 0.4) },
        new[] { (1.5, 2.0) },
        Array.Empty<(double, double)>(),
    };

    private int[] Voice(Chord chord)
    {
        int[] best = _lastVoicing;
        int bestCost = int.MaxValue;
        foreach (var form in chord.Voicings)
        {
            for (int oct = 3; oct <= 5; oct++)
            {
                int baseNote = oct * 12 + chord.Root;
                var v = form.Select(i => baseNote + i).ToArray();
                if (v[0] < 47 || v[0] > 61) continue;
                int cost = 0;
                for (int i = 0; i < 4; i++) cost += Math.Abs(v[i] - _lastVoicing[i]);
                if (cost < bestCost) { bestCost = cost; best = v; }
            }
        }
        _lastVoicing = best;
        return best;
    }

    private void Comp(Segment seg)
    {
        int bars = (int)(seg.Beats / 4);
        double restChance = seg.Kind == SegmentKind.Solo ? 0.12 : 0.05;
        for (int bar = 0; bar < bars; bar++)
        {
            var pattern = R < restChance ? CompPatterns[^1] : CompPatterns[_rng.Next(CompPatterns.Length - 1)];
            if (seg.Kind == SegmentKind.Intro && R < 0.4) pattern = CompPatterns[2];
            bool twoChords = seg.ChordAt(bar * 4) != seg.ChordAt(bar * 4 + 2);
            if (twoChords && R < 0.5) pattern = new[] { (0.0, 1.5), (2.0, 1.5) };
            foreach (var (at, len) in pattern)
            {
                double beat = bar * 4 + at;
                var chord = seg.ChordAt(beat);
                if (at % 1 != 0 && seg.ChordAt(beat + 0.5) != chord) chord = seg.ChordAt(beat + 0.5); // anticipation
                if (seg.LastBeforeEnding && beat + 0.5 >= seg.Beats) continue;
                var v = Voice(chord);
                float vel = (seg.Kind == SegmentKind.Solo ? 0.36f : 0.42f) + (float)(R * 0.1);
                foreach (var n in v) seg.Events.Add(new Ev(Inst.Piano, beat + R * 0.02, len, n, vel));
            }
        }
    }

    // ───────────────────────── heads ─────────────────────────

    private void Head(Segment seg)
    {
        foreach (var n in HeadFor(seg.Tune))
        {
            if (seg.LastBeforeEnding && n.Beat >= seg.Beats - 2) continue;
            seg.Events.Add(new Ev(Inst.Piano, n.Beat, n.Length * 0.92, n.Midi, n.Velocity));
            seg.Events.Add(new Ev(Inst.Piano, n.Beat, n.Length * 0.92, n.Midi - 12, n.Velocity * 0.72f)); // octaves
        }
        if (seg.LastBeforeEnding) _lastSolo = 72;
    }

    private List<MelodyNote> HeadFor(Tune tune)
    {
        if (_heads.TryGetValue(tune, out var h)) return h;
        h = tune.HeadStyle switch
        {
            HeadStyle.Written => tune.WrittenHead.ToList(),
            HeadStyle.Riff => HeadComposer.Riff(tune),
            _ => HeadComposer.Sequence(tune),
        };
        _heads[tune] = h;
        return h;
    }

    // ───────────────────────── solos ─────────────────────────

    private static readonly int[] BluesScale = { 0, 3, 5, 6, 7, 10 };

    private void Solo(Segment seg)
    {
        var tune = seg.Tune;
        double intensity = (seg.Index + 1.0) / seg.Of;
        int low = 60 + (int)(intensity * 3), high = 81 + (int)(intensity * 5);
        int cur = Math.Clamp(_lastSolo, low, high);
        int dir = R < 0.5 ? 1 : -1;
        double pos = seg.Index == 0 ? 0.5 : _rng.Next(0, 3) * 0.5;
        List<(double, double, int)>? lastPhrase = null;

        while (pos < seg.Beats - 1.5)
        {
            double phraseLen = Pick(3.0, 4.0, 4.0, 5.5, 6.0, 8.0) + (intensity > 0.7 ? 2 : 0);
            double end = Math.Min(pos + phraseLen, seg.Beats - 0.5);
            bool blues = tune.Blues && R < 0.35;
            var phrase = new List<(double Beat, double Len, int Midi)>();

            if (lastPhrase is { Count: > 2 } && R < 0.25)
            {
                // Restate the last idea, moved to fit the current chord (a sequence).
                double shift = pos - lastPhrase[0].Item1;
                var chord = seg.ChordAt(pos);
                int start = Pitch.Nearest(lastPhrase[0].Item3 + Pick(-2, 2, 3, -3, 5), chord.Root, chord.Tones);
                int delta = start - lastPhrase[0].Item3;
                foreach (var (b, l, mi) in lastPhrase)
                {
                    double nb = b + shift;
                    if (nb >= end) break;
                    var c = seg.ChordAt(nb);
                    int m = Pitch.Nearest(mi + delta, c.Root, nb % 1 == 0 ? c.Tones : c.Scale);
                    phrase.Add((nb, l, Math.Clamp(m, low - 2, high + 2)));
                }
                cur = phrase.Count > 0 ? phrase[^1].Midi : cur;
                pos = phrase.Count > 0 ? phrase[^1].Beat + phrase[^1].Len : end;
            }
            else
            {
                while (pos < end - 0.01)
                {
                    bool onBeat = Math.Abs(pos % 1) < 1e-6;
                    double r = R;
                    List<(double At, double Len)> cell;
                    if (onBeat && r < 0.1 + 0.08 * intensity && pos + 1 <= end)
                        cell = new() { (pos, 1.0 / 3), (pos + 1.0 / 3, 1.0 / 3), (pos + 2.0 / 3, 1.0 / 3) };
                    else if (onBeat && r < 0.28 && pos + 1 <= end)
                        cell = new() { (pos, 1.0) };
                    else
                        cell = new() { (pos, 0.5) };

                    foreach (var (at, len) in cell)
                    {
                        var c = seg.ChordAt(at);
                        bool strong = Math.Abs(at % 1) < 1e-6;
                        int root = blues ? tune.KeyRoot : c.Root;
                        int[] set = blues ? BluesScale : c.Scale;
                        int next;
                        double q = R;
                        if (strong && q < 0.5) next = Pitch.Step(cur, dir, c.Root, c.Tones.Take(4).ToArray());
                        else if (q < 0.68) next = Pitch.Step(cur, dir, root, set);
                        else if (q < 0.86) next = Pitch.Step(Pitch.Step(cur, dir, c.Root, c.Tones.Take(4).ToArray()), dir, c.Root, c.Tones.Take(4).ToArray());
                        else next = cur + dir;
                        if (next > high) { dir = -1; next = Pitch.Step(cur, -1, root, set); }
                        if (next < low) { dir = 1; next = Pitch.Step(cur, 1, root, set); }
                        if (Math.Abs(next - cur) > 4) dir = -dir;
                        else if (R < 0.16) dir = -dir;
                        if (blues && strong && R < 0.25)
                            phrase.Add((at - 0.09, 0.08, next - 1)); // crushed grace note
                        phrase.Add((at, len, next));
                        cur = next;
                    }
                    pos = cell[^1].At + cell[^1].Len;
                }
                // Land the phrase on a chord tone and let it ring.
                if (phrase.Count > 0)
                {
                    var (b, _, mi) = phrase[^1];
                    var c = seg.ChordAt(b);
                    int landing = Pitch.Nearest(mi, c.Root, c.GuideTones);
                    double ring = Math.Min(Pick(1.0, 1.5, 2.0), seg.Beats - b);
                    phrase[^1] = (b, Math.Max(0.5, ring), landing);
                    cur = landing;
                    pos = b + ring;
                }
                lastPhrase = phrase.Where(p => p.Len > 0.1).ToList();
            }

            foreach (var (b, l, mi) in phrase)
            {
                bool off = Math.Abs(b % 1 - 0.5) < 1e-6;
                float vel = 0.52f + (off ? 0.1f : 0f) + (float)(R * 0.1) + (float)(intensity * 0.06);
                if (l < 0.1) vel = 0.35f;
                seg.Events.Add(new Ev(Inst.Piano, b, l * 0.9, mi, vel));
            }
            pos += Pick(0.5, 1.0, 1.0, 1.5, 2.0, 2.5) * (intensity > 0.7 ? 0.7 : 1);
            pos = Math.Round(pos * 2) / 2;
        }
        _lastSolo = cur;
    }

    // ───────────────────────── ending ─────────────────────────

    private void WriteEnding(Segment seg)
    {
        var t = seg.Tune.Tonic;
        int root = seg.Tune.KeyRoot;
        int[] colour = t.Quality == Quality.Min6 ? new[] { 3, 7, 9, 14 } : new[] { 4, 7, 9, 14 };
        var notes = new List<int> { 36 + root - (root > 7 ? 12 : 0) + 12 };
        notes.AddRange(colour.Select(i => 48 + root + i));
        notes.Add(60 + root + 12 + colour[0]);
        notes.Add(72 + root);
        double at = 0;
        foreach (var n in notes.OrderBy(x => x))
        {
            seg.Events.Add(new Ev(Inst.Piano, at, 7.5, n, 0.55f));
            at += 0.07;
        }
        seg.Events.Add(new Ev(Inst.Bass, 0, 6.5, Fit(24 + root), 0.85f));
        seg.Events.Add(new Ev(Inst.Crash, 0, 0, 0, 0.9f));
        seg.Events.Add(new Ev(Inst.Kick, 0, 0, 0, 0.6f));
        _lastBass = 38;
        _lastSolo = 72;
    }
}

/// <summary>Composes heads in a fixed way per tune, so each tune always has the same theme.</summary>
internal static class HeadComposer
{
    /// <summary>Riff blues: one two-bar riff on the blues scale, answered every four bars.</summary>
    public static List<MelodyNote> Riff(Tune tune)
    {
        var rng = new Random(tune.HeadSeed);
        int[] blues = { 0, 3, 4, 5, 7, 10 }; // major blues flavour: b3→3
        var rhythm = new (double At, double Len)[] { (0.5, .5), (1, .5), (1.5, 1), (3, .5), (3.5, .5), (4, 1.5), (5.5, .5), (6, 1) };
        int k = tune.KeyRoot + 60 + (tune.KeyRoot > 5 ? -12 : 0);
        // Contour: rise, accent, fall – chosen once from the seed.
        int[] steps = { 0, 1, 2, 3, 2, 0, -1, 0 };
        for (int i = 1; i < steps.Length - 1; i++) if (rng.NextDouble() < 0.3) steps[i] += rng.Next(-1, 2);
        var degreeNotes = new List<int>();
        for (int m = k - 12; m <= k + 24; m++) if (blues.Contains(Chord.Mod12(m - tune.KeyRoot))) degreeNotes.Add(m);
        int anchor = degreeNotes.IndexOf(degreeNotes.First(x => x >= k + 7));

        var head = new List<MelodyNote>();
        for (int phrase = 0; phrase < tune.BarCount / 4; phrase++)
        {
            double b0 = phrase * 16;
            int lift = phrase == 2 ? 1 : 0;
            for (int i = 0; i < rhythm.Length; i++)
            {
                int idx = Math.Clamp(anchor + steps[i] + lift, 0, degreeNotes.Count - 1);
                float v = i == 2 || i == 5 ? 0.85f : 0.68f;
                head.Add(new MelodyNote(b0 + rhythm[i].At, rhythm[i].Len, degreeNotes[idx], v));
            }
            // Answer: a held guide tone, then a pickup.
            var c = tune.ChordAt(b0 + 8);
            int held = phrase == tune.BarCount / 4 - 1 ? k + 12 : Pitch.Nearest(k + 10, c.Root, c.GuideTones);
            head.Add(new MelodyNote(b0 + 8, phrase == tune.BarCount / 4 - 1 ? 3 : 2.5, held, 0.8f));
            if (phrase < tune.BarCount / 4 - 1)
            {
                var c2 = tune.ChordAt(b0 + 11);
                head.Add(new MelodyNote(b0 + 11, 0.5, Pitch.Step(held, -1, c2.Root, c2.Scale), 0.65f));
                head.Add(new MelodyNote(b0 + 11.5, 0.5, Pitch.Step(held, 1, c2.Root, c2.Scale), 0.7f));
            }
        }
        return head;
    }

    /// <summary>A lyrical theme that follows the guide tones down the cycle of fifths.</summary>
    public static List<MelodyNote> Sequence(Tune tune)
    {
        var rng = new Random(tune.HeadSeed);
        var head = new List<MelodyNote>();
        int prevLong = 72;
        for (int unit = 0; unit < tune.BarCount / 2; unit++)
        {
            double b0 = unit * 8;
            bool last = unit == tune.BarCount / 2 - 1;
            var c = tune.ChordAt(b0 + 1.5);
            int target = Pitch.Nearest(prevLong - (unit % 4 == 3 ? 0 : 1), c.Root, c.GuideTones);
            if (target > 79) target -= 12;
            if (target < 65) target += 12;
            int dir = unit % 2 == 0 ? 1 : -1;
            // Three pickup eighths that run into the long note.
            int n3 = Pitch.Step(target, -dir, c.Root, c.Scale);
            int n2 = Pitch.Step(n3, -dir, c.Root, c.Scale);
            int n1 = Pitch.Step(n2, -dir, c.Root, c.Scale);
            head.Add(new MelodyNote(b0, .5, n1, .66f));
            head.Add(new MelodyNote(b0 + .5, .5, n2, .7f));
            head.Add(new MelodyNote(b0 + 1, .5, n3, .74f));
            head.Add(new MelodyNote(b0 + 1.5, last ? 4.5 : 2.5, last ? Pitch.Nearest(target, tune.KeyRoot, new[] { 0 }) : target, .85f));
            if (!last)
            {
                var c2 = tune.ChordAt(b0 + 6);
                int turn = Pitch.Step(target, rng.NextDouble() < 0.5 ? 1 : -1, c2.Root, c2.Scale);
                head.Add(new MelodyNote(b0 + 5, .5, Pitch.Step(turn, 1, c2.Root, c2.Scale), .62f));
                head.Add(new MelodyNote(b0 + 5.5, 1.5, Pitch.Nearest(turn, c2.Root, c2.Tones), .72f));
            }
            prevLong = target;
        }
        return head;
    }
}
