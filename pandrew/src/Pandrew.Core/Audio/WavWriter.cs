namespace Pandrew.Core.Audio;

/// <summary>Writes 16-bit PCM WAV files (used by the self-test and the "export the music" option).</summary>
public static class WavWriter
{
    public static void Write(Stream s, float[] interleaved, int sampleRate, int channels = 2)
    {
        using var w = new BinaryWriter(s, System.Text.Encoding.ASCII, leaveOpen: true);
        int dataBytes = interleaved.Length * 2;
        w.Write("RIFF"u8.ToArray()); w.Write(36 + dataBytes); w.Write("WAVE"u8.ToArray());
        w.Write("fmt "u8.ToArray()); w.Write(16); w.Write((short)1); w.Write((short)channels);
        w.Write(sampleRate); w.Write(sampleRate * channels * 2); w.Write((short)(channels * 2)); w.Write((short)16);
        w.Write("data"u8.ToArray()); w.Write(dataBytes);
        foreach (var f in interleaved) w.Write((short)Math.Clamp((int)Math.Round(f * 32767), -32768, 32767));
    }
}
