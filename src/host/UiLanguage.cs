using System.Globalization;

namespace NearPort;

// Windows-owned prompts follow the desktop choice. The phone sets its own language.
internal static class UiLanguage
{
    internal static volatile bool English = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName != "zh";
    internal static string Pick(string chinese, string english) => English ? english : chinese;
}
