namespace Endgame.Infrastructure.Work;

/// <summary>How a hire proposal is asked about, in Home's needs and its notification.</summary>
public static class HireText
{
    /// <summary>
    /// "Hire Theo as Software engineer?" — and a proposal named after its role asked once: "Hire a Gap researcher?", never
    /// "Hire Gap researcher as Gap researcher?" (real-stack review 6, #15). With <paramref name="place"/>, the place it is
    /// for is named too ("Hire Theo as Software engineer for Dive Seat Sheet?"), so proposals for the same role in several
    /// places never read as one card shown four times (real-stack review 7, #3).
    /// </summary>
    public static string Question(string name, string role, string? place = null)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(role);
        var at = string.IsNullOrWhiteSpace(place) ? "" : $" for {place.Trim()}";
        return string.Equals(name.Trim(), role.Trim(), StringComparison.OrdinalIgnoreCase)
            ? $"Hire {Article(role)} {role.Trim()}{at}?"
            : $"Hire {name} as {role}{at}?";
    }

    /// <summary>
    /// The place each open proposal's question names: only where the same role is proposed in more than one place, so a
    /// single proposal stays short. <paramref name="open"/> is every proposal still waiting, each with the name of the
    /// place it is for (null at the organisation itself, which is never named). Returns the place to name, by proposal.
    /// </summary>
    public static IReadOnlyDictionary<Guid, string?> PlacesToName(IReadOnlyList<(Guid Id, string Role, string? Place)> open)
    {
        ArgumentNullException.ThrowIfNull(open);
        var named = new Dictionary<Guid, string?>();
        foreach (var same in open.GroupBy(h => h.Role.Trim(), StringComparer.OrdinalIgnoreCase))
        {
            var several = same.Select(h => h.Place?.Trim() ?? "").Distinct(StringComparer.OrdinalIgnoreCase).Count() > 1;
            foreach (var h in same)
            {
                named[h.Id] = several && !string.IsNullOrWhiteSpace(h.Place) ? h.Place.Trim() : null;
            }
        }

        return named;
    }

    /// <summary>
    /// What became of a proposal, said as its question was: "Theo was hired as Software engineer", "Hiring a Gap researcher
    /// was withdrawn", "A Gap researcher was not hired" — never "Gap researcher as Gap researcher" (real-stack review 7, #19).
    /// </summary>
    public static string Outcome(string name, string role, bool accepted, bool withdrawn)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(role);
        if (!string.Equals(name.Trim(), role.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return accepted ? $"{name} was hired as {role}" : withdrawn ? $"Hiring {name} as {role} was withdrawn" : $"{name} was not hired as {role}";
        }

        var one = $"{Article(role)} {role.Trim()}";
        return accepted ? $"{char.ToUpperInvariant(one[0])}{one[1..]} was hired" : withdrawn ? $"Hiring {one} was withdrawn" : $"{char.ToUpperInvariant(one[0])}{one[1..]} was not hired";
    }

    private static string Article(string word) => word.TrimStart().Length > 0 && "aeiouAEIOU".Contains(word.TrimStart()[0], StringComparison.Ordinal) ? "an" : "a";
}
