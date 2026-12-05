using System.Globalization;

namespace Endgame.Domain.Workforce;

/// <summary>
/// The names the platform gives the people it hires (v17, "every project's engineer is Theo"): distinct within an organisation,
/// from a pool large enough that a suffix ("Theo 2") is needed only once every name in it is taken. Deterministic: the same
/// organisation, with the same people, always gives the same names. A name somebody chose for a hire is theirs and is kept.
/// </summary>
public static class EmployeeNames
{
    /// <summary>The pool, in the order names are given.</summary>
    public static readonly IReadOnlyList<string> Pool =
    [
        "Theo", "Nadia", "Ines", "Marek", "Priya", "Jonas", "Amara", "Felix", "Leni", "Rafael", "Saoirse", "Tariq",
        "Elin", "Bruno", "Yara", "Kofi", "Maren", "Dario", "Hana", "Lucas", "Zofia", "Emeka", "Ilse", "Otto",
        "Anouk", "Bilal", "Clio", "Desmond", "Esme", "Farid", "Greta", "Hugo", "Isla", "Jasper", "Kaia", "Leon",
        "Mira", "Niko", "Orla", "Pavel", "Quinn", "Rhea", "Soren", "Talia", "Umar", "Vera", "Wim", "Xavi",
        "Yusuf", "Zara", "Adele", "Beck", "Celeste", "Dmitri", "Eamon", "Freya", "Gideon", "Halima", "Ivo", "Juno",
        "Kenji", "Lorna", "Mateo", "Noor",
    ];

    /// <summary>
    /// <paramref name="count"/> names nobody in <paramref name="taken"/> goes by (compared trimmed and without case): the first free
    /// ones of <see cref="Pool"/> in order, then pool names with a number ("Theo 2") once the pool is used up.
    /// </summary>
    public static IReadOnlyList<string> Fresh(IEnumerable<string> taken, int count)
    {
        ArgumentNullException.ThrowIfNull(taken);
        ArgumentOutOfRangeException.ThrowIfNegative(count);
        var used = Used(taken);
        var names = new List<string>(count);
        for (var round = 1; names.Count < count; round++)
        {
            foreach (var name in Pool)
            {
                var candidate = round == 1 ? name : string.Create(CultureInfo.InvariantCulture, $"{name} {round}");
                if (names.Count < count && used.Add(candidate))
                {
                    names.Add(candidate);
                }
            }
        }

        return names;
    }

    /// <summary>
    /// The name a hire the platform raised is given: <paramref name="wanted"/> while nobody in <paramref name="taken"/> goes by it,
    /// else the first free name of the pool ("Sol" for a second division lead becomes the next free pool name), else, with the
    /// pool exhausted, <paramref name="wanted"/> with the first free number ("Sol 2").
    /// </summary>
    public static string Distinct(string wanted, IEnumerable<string> taken)
    {
        ArgumentNullException.ThrowIfNull(wanted);
        ArgumentNullException.ThrowIfNull(taken);
        var used = Used(taken);
        var name = wanted.Trim();
        if (name.Length == 0 || !used.Contains(name))
        {
            return name;
        }

        if (Pool.FirstOrDefault(p => !used.Contains(p)) is { } free)
        {
            return free;
        }

        for (var n = 2; ; n++)
        {
            var numbered = string.Create(CultureInfo.InvariantCulture, $"{name} {n}");
            if (!used.Contains(numbered))
            {
                return numbered;
            }
        }
    }

    private static HashSet<string> Used(IEnumerable<string> taken) => new(taken.Where(t => t is not null).Select(t => t.Trim()), StringComparer.OrdinalIgnoreCase);
}
