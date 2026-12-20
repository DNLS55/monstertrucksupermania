using System.Text.Json;

namespace Pandrew;

/// <summary>Remembered choices, kept in %APPDATA%\Pandrew\settings.json.</summary>
internal sealed class Settings
{
    public bool MusicOn { get; set; } = true;
    public float Volume { get; set; } = 0.7f;
    public bool Vinyl { get; set; } = true;
    public int Mode { get; set; }          // 0 one PDF, 1 one per photo
    public int Page { get; set; }          // 0 A4, 1 Letter, 2 photo-shaped
    public int Quality { get; set; } = 1;  // 0 best, 1 balanced, 2 small
    public string? SlideshowFolder { get; set; }
    public bool ShowSlideshow { get; set; }
    public string? LastOutputFolder { get; set; }
    public bool Ocr { get; set; } = true;
    public bool SmartNames { get; set; } = true;
    // Off until the user says yes once: asking sends document text through the helper.
    public bool AskClaude { get; set; }
    public bool AskChatGpt { get; set; }
    public bool AiConsentAsked { get; set; }

    private static string FilePath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Pandrew", "settings.json");

    public static Settings Load()
    {
        try
        {
            if (File.Exists(FilePath))
                return JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath)) ?? new Settings();
        }
        catch { /* a damaged settings file is not worth a crash */ }
        return new Settings();
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        }
        catch { }
    }
}
