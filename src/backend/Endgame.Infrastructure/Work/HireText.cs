namespace Endgame.Infrastructure.Work;

/// <summary>How a hire proposal is asked about, in Home's needs and its notification.</summary>
public static class HireText
{
    /// <summary>
    /// "Hire Theo as Software engineer?" — and a proposal named after its role asked once: "Hire a Gap researcher?", never
    /// "Hire Gap researcher as Gap researcher?" (real-stack review 6, #15).
    /// </summary>
    public static string Question(string name, string role) =>
        string.Equals(name.Trim(), role.Trim(), StringComparison.OrdinalIgnoreCase)
            ? $"Hire {Article(role)} {role.Trim()}?"
            : $"Hire {name} as {role}?";

    private static string Article(string word) => word.TrimStart().Length > 0 && "aeiouAEIOU".Contains(word.TrimStart()[0], StringComparison.Ordinal) ? "an" : "a";
}
