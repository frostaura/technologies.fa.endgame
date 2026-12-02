namespace Endgame.Domain.Runs;

/// <summary>
/// How a step is said while it is under way, and what each research strand searches the web for — shared by the harness,
/// which asks the owner, and the control plane, which says an older run's asks again as a new one would.
/// </summary>
public static class StepWords
{
    /// <summary>What each research strand's web searches are for, as the owner is asked about them ("Let Iris search the web to …?").</summary>
    public static readonly IReadOnlyDictionary<string, string> SearchPurposes = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["existing"] = "find products that already do this",
        ["gap"] = "find what existing products leave undone",
        ["demand"] = "find evidence people will pay for it",
    };

    /// <summary>
    /// The owner's question about a step's web searches, one whole sentence naming who searches and what for (real-stack
    /// review 7, #17): "Let Iris search the web to find what existing products leave undone?"; without a purpose, from the
    /// step's heading as what it is doing ("… while looking for competitors?"); with no worker, the step is "this step".
    /// </summary>
    public static string WebSearchQuestion(string? step, string? worker = null, string? purpose = null)
    {
        var who = string.IsNullOrWhiteSpace(worker) ? "this step" : worker.Trim();
        if (!string.IsNullOrWhiteSpace(purpose))
        {
            return Words.Clamp($"Let {who} search the web to {purpose.Trim().TrimEnd('.', '?')}?", 300);
        }

        return Words.Clamp(string.IsNullOrWhiteSpace(step) ? $"Let {who} search the web?" : $"Let {who} search the web while {Doing(step.Trim().TrimEnd('.', '?'))}?", 300);
    }

    private static readonly Dictionary<string, string> Irregular = new(StringComparer.OrdinalIgnoreCase)
    {
        ["drew"] = "drawing",
        ["wrote"] = "writing",
        ["built"] = "building",
        ["found"] = "finding",
        ["made"] = "making",
        ["read"] = "reading",
        ["ran"] = "running",
        ["took"] = "taking",
        ["gave"] = "giving",
        ["chose"] = "choosing",
        ["set"] = "setting",
        ["put"] = "putting",
        ["planned"] = "planning",
        ["shipped"] = "shipping",
        ["stopped"] = "stopping",
        ["priced"] = "pricing",
        ["placed"] = "placing",
        ["used"] = "using",
    };

    /// <summary>A step's past-tense heading as what it is doing: "Looked for existing products" → "looking for existing products".</summary>
    public static string Doing(string heading)
    {
        var text = (heading ?? "").Trim();
        var and = text.IndexOf(" and ", StringComparison.Ordinal);
        if (and > 0 && FirstVerbIsPast(text[(and + 5)..]))
        {
            // "Weighed the evidence and wrote the verdict" → "weighing the evidence and writing the verdict".
            return Doing(text[..and]) + " and " + Doing(text[(and + 5)..]);
        }

        var space = text.IndexOf(' ', StringComparison.Ordinal);
        var verb = space < 0 ? text : text[..space];
        var rest = space < 0 ? "" : text[space..];
        var doing = Irregular.TryGetValue(verb, out var known) ? known
            : verb.Length > 4 && verb.EndsWith("ed", StringComparison.OrdinalIgnoreCase) ? verb[..^2].ToLowerInvariant() + "ing"
            : verb.Length > 0 ? char.ToLowerInvariant(verb[0]) + verb[1..] : verb;
        return doing + rest;
    }

    private static bool FirstVerbIsPast(string clause)
    {
        var verb = clause.Split(' ', 2)[0];
        return Irregular.ContainsKey(verb) || (verb.Length > 4 && verb.EndsWith("ed", StringComparison.OrdinalIgnoreCase));
    }
}
