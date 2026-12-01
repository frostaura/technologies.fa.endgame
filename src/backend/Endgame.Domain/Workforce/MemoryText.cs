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

    /// <summary>The most characters a distilled title keeps: a few words naming the entry.</summary>
    public const int TitleRoom = 90;

    /// <summary>The most characters a distilled body keeps: one or two sentences.</summary>
    public const int BodyRoom = 320;

    /// <summary>
    /// What an employee or the platform writes into a memory, distilled to what a person would write (real-stack review
    /// 5, #1 — Theo's memory read like a log file): no code, file paths, commands, ids or Markdown; where the harness cut
    /// a long text, only the whole words before the cut; the title one short sentence and the body at most two, each cut
    /// only between words. A person's own words are never rewritten (they go through <see cref="Readable"/> alone).
    /// </summary>
    public static (string Title, string Body) Distil(string? title, string? body)
    {
        var t = Capital(Sentence(Plain(title), TitleRoom, 1));
        var b = Capital(Sentence(Plain(body), BodyRoom, 2));
        return (t.Length > 0 ? t : Sentence(b, TitleRoom, 1).TrimEnd('.'), b.Length > 0 ? b : t);
    }

    private static string Capital(string s) => s.Length > 0 && char.IsLower(s[0]) ? char.ToUpperInvariant(s[0]) + s[1..] : s;

    /// <summary>
    /// Whether two entries of one kind say the same thing: their words (case, punctuation and order aside) overlap by at
    /// least <paramref name="threshold"/> of their union. "Calls made: GET, POST" and "POST, GET" are one lesson.
    /// </summary>
    public static bool Same(string titleA, string bodyA, string titleB, string bodyB, double threshold = 0.8)
    {
        var a = Words($"{titleA} {bodyA}");
        var b = Words($"{titleB} {bodyB}");
        if (a.Count == 0 || b.Count == 0)
        {
            return false;
        }

        var shared = a.Count(b.Contains);
        return (double)shared / (a.Count + b.Count - shared) >= threshold;
    }

    private static HashSet<string> Words(string text) =>
        WordToken().Matches(text.ToLowerInvariant()).Select(m => m.Value).ToHashSet(StringComparer.Ordinal);

    /// <summary>The words a person reads: the head before any cut, then code, paths, commands, ids and Markdown taken out.</summary>
    private static string Plain(string? text)
    {
        var s = text ?? "";
        s = Fence().Replace(s, " ");
        // Where the harness cut the middle out, the words before it stand alone; the word the cut broke goes too.
        var cut = CutMarker().Match(s);
        if (cut.Success)
        {
            var head = s[..cut.Index].TrimEnd();
            var space = head.LastIndexOf(' ');
            s = (space > 0 ? head[..space] : "").TrimEnd(',', ';', ':', ' ') + "…";
        }

        // A bracketed aside that holds code ("(calls made: GET api/books)", "(head -n <line> then append)") is evidence, not words.
        s = CodeAside().Replace(s, "");
        // An inline code span: its words kept when they are words, the span dropped when it is code.
        s = CodeSpan().Replace(s, m => LooksLikeCode(m.Groups[1].Value) ? "" : m.Groups[1].Value);
        s = Placeholder().Replace(s, "");
        s = Guid().Replace(s, "");
        // A call an app made ("GET api/books") and a path or a file ("docs/app.md", "PROGRESS.md"): named in words.
        s = HttpCall().Replace(s, "a call");
        s = FilePath().Replace(s, m => FileName(m.Groups["stem"].Value, m.Groups["ext"].Value));
        s = BarePath().Replace(s, "");
        // An identifier written in code ("call_app"): its words.
        s = Snake().Replace(s, m => m.Value.Replace('_', ' '));
        s = Readable(s);
        s = SpaceBeforePunctuation().Replace(s, "$1");
        s = EmptyBrackets().Replace(s, "");
        return Whitespace().Replace(s, " ").Trim().TrimStart(',', ';', ':', ' ');
    }

    /// <summary>"PROGRESS.md" → "the progress notes"; "src/app.tsx" → "the app file".</summary>
    private static string FileName(string stem, string ext)
    {
        var words = stem.Replace('_', ' ').Replace('-', ' ').ToLowerInvariant();
        return ext.Equals("md", StringComparison.OrdinalIgnoreCase) || ext.Equals("txt", StringComparison.OrdinalIgnoreCase)
            ? $"the {words} notes"
            : $"the {words} file";
    }

    private static bool LooksLikeCode(string text) => CodeChars().IsMatch(text) || HttpCall().IsMatch(text);

    /// <summary>At most <paramref name="sentences"/> whole sentences in <paramref name="room"/> characters; past that, cut between words with "…".</summary>
    private static string Sentence(string text, int room, int sentences)
    {
        if (text.Length == 0)
        {
            return "";
        }

        var ends = SentenceEnd().Matches(text).Select(m => m.Index + 1).Where(i => i <= room).ToList();
        if (ends.Count >= sentences)
        {
            return text[..ends[sentences - 1]].Trim();
        }

        if (text.Length <= room)
        {
            return text;
        }

        if (ends.Count > 0 && ends[^1] > room / 2)
        {
            return text[..ends[^1]].Trim();
        }

        var space = text.LastIndexOf(' ', room - 1);
        var head = space > room / 3 ? text[..space] : text[..(room - 1)];
        return head.TrimEnd(',', ';', ':', ' ', '.', '…', '-', '–', '—') + "…";
    }

    [GeneratedRegex(@"[a-z0-9]+")]
    private static partial Regex WordToken();

    [GeneratedRegex(@"\s*\([^()]*?(?:[/_<>=`{}$\\]|\s-{1,2}[a-z]|\b(?:GET|POST|PUT|PATCH|DELETE)\b)[^()]*\)")]
    private static partial Regex CodeAside();

    [GeneratedRegex(@"`([^`]*)`")]
    private static partial Regex CodeSpan();

    [GeneratedRegex(@"[/_<>=(){}$\\]|^\s*[a-z]+\s+-{1,2}[a-z]")]
    private static partial Regex CodeChars();

    [GeneratedRegex(@"<[^<>\s][^<>]{0,40}>")]
    private static partial Regex Placeholder();

    [GeneratedRegex(@"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", RegexOptions.IgnoreCase)]
    private static partial Regex Guid();

    [GeneratedRegex(@"\b(?:GET|POST|PUT|PATCH|DELETE)\s+/?[\w.{}-]+(?:/[\w.{}-]*)*")]
    private static partial Regex HttpCall();

    [GeneratedRegex(@"(?<![\w/])(?:[\w.-]+/)*(?<stem>[A-Za-z][\w-]*)\.(?<ext>md|txt|cs|csproj|ts|tsx|js|jsx|mjs|json|ya?ml|py|sh|html|css|sql|toml|env|lock)\b")]
    private static partial Regex FilePath();

    [GeneratedRegex(@"(?<![\w/])/?[\w.-]+(?:/[\w.{}-]+){2,}/?|(?<![\w/<])/[\w.-]+/[\w.{}-]+")]
    private static partial Regex BarePath();

    [GeneratedRegex(@"\b[a-z]+(?:_[a-z0-9]+)+\b")]
    private static partial Regex Snake();

    [GeneratedRegex(@"\s+([,.;:!?)])")]
    private static partial Regex SpaceBeforePunctuation();

    [GeneratedRegex(@"\(\s*[,;:]?\s*\)")]
    private static partial Regex EmptyBrackets();

    [GeneratedRegex(@"[.!?](?=\s|$)")]
    private static partial Regex SentenceEnd();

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
