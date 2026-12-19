using Pandrew.Core;

namespace Pandrew;

/// <summary>A photo in the list.</summary>
internal sealed class PhotoItem
{
    public PhotoItem(string path) => Path = path;
    public string Path { get; }
    public string Name => System.IO.Path.GetFileName(Path);
    public int Rotation { get; set; }
    public Bitmap? Thumb { get; set; }
    public int ThumbRotation { get; set; } = -1;
    public string Info { get; set; } = "reading…";
    public string? Error { get; set; }
    public bool Removed { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public override string ToString() => Name;
}

/// <summary>Loads thumbnails two at a time in the background.</summary>
internal sealed class ThumbLoader
{
    private readonly SemaphoreSlim _gate = new(2);
    private readonly Control _owner;
    private readonly Action _changed;

    public ThumbLoader(Control owner, Action changed) { _owner = owner; _changed = changed; }

    public void Load(PhotoItem item, int px)
    {
        int rotation = item.Rotation;
        Task.Run(async () =>
        {
            await _gate.WaitAsync();
            try
            {
                var p = Imaging.Preview(item.Path, (uint)px, rotation);
                using var ms = new MemoryStream(p.Jpeg);
                var bmp = new Bitmap(ms);
                long bytes = new FileInfo(item.Path).Length;
                var fmt = Imaging.SniffFile(item.Path);
                return (bmp, (string?)null, bytes, fmt);
            }
            catch (Exception ex) { return ((Bitmap?)null, Converter.Friendly(ex), 0L, SniffedFormat.Unknown); }
            finally { _gate.Release(); }
        }).ContinueWith(t =>
        {
            if (_owner.IsDisposed || !_owner.IsHandleCreated) return;
            _owner.BeginInvoke(() =>
            {
                var (bmp, err, bytes, fmt) = t.Result;
                if (item.Removed || rotation != item.Rotation) { bmp?.Dispose(); return; } // superseded
                item.Thumb?.Dispose();
                item.Thumb = bmp;
                item.ThumbRotation = rotation;
                item.Error = err;
                item.Info = err ?? $"{FormatName(fmt)} · {Size(bytes)}";
                _changed();
            });
        });
    }

    private static string FormatName(SniffedFormat f) => f switch
    {
        SniffedFormat.Heif => "HEIC",
        SniffedFormat.Unknown => "photo",
        _ => f.ToString().ToUpperInvariant(),
    };

    private static string Size(long b) => b > 1 << 20 ? $"{b / 1048576.0:0.0} MB" : $"{Math.Max(1, b / 1024)} KB";
}
