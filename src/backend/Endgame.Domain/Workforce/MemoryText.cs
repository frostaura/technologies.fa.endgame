using System.Text.RegularExpressions;

namespace Endgame.Domain.Workforce;

/// <summary>
/// An employee's memory is read by a person (the employee page) as much as by the employee. Whatever wrote an entry —
/// the employee's own note, a lesson taken from a check's fault, an entry kept from before this rule — it is served and
/// stored as words a person reads: no tool-output cut marker ("... [862 characters cut] ..."), no Markdown code ticks or
/// fences, no heading hashes, no "..." standing in for a cut. The words themselves are kept.
/// </summary>
public static partial class MemoryText
{
    /// <summary>The words of a memory's title or body, as a person reads them.</summary>
    public static string Readable(string? text)
    {
        var s = text ?? "";
        // A fenced block is raw output pasted whole: it is evidence, not a sentence — kept out.
        s = Fence().Replace(s, " ");
        // The harness's cut marker, with the dots around it: the words on either side are joined by one ellipsis.
        s = CutMarker().Replace(s, " … ");
        // Inline code ticks: the name inside is kept, the ticks go.
        s = s.Replace("`", "", StringComparison.Ordinal);
        // A Markdown heading's hashes, at a line's start or quoted ("## Next"): the heading's words are kept.
        s = Hashes().Replace(s, "$1");
        // A cut written as three dots: the one ellipsis.
        s = Dots().Replace(s, "…");
        s = Whitespace().Replace(s, " ").Trim();
        // An ellipsis may not lead, nor stand twice.
        s = Repeated().Replace(s, "…");
        return s.TrimStart('…', ' ');
    }

    [GeneratedRegex(@"```[\s\S]*?(?:```|$)")]
    private static partial Regex Fence();

    [GeneratedRegex(@"\s*(?:\.{3}|…)?\s*\[\s*(?:\d+|N)\s+characters?\s+cut\s*\]\s*(?:\.{3}|…)?\s*", RegexOptions.IgnoreCase)]
    private static partial Regex CutMarker();

    [GeneratedRegex(@"(^|[\s""“'(])#{1,6}\s+", RegexOptions.Multiline)]
    private static partial Regex Hashes();

    [GeneratedRegex(@"\.{3,}")]
    private static partial Regex Dots();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();

    [GeneratedRegex(@"…(?:\s*…)+")]
    private static partial Regex Repeated();
}
