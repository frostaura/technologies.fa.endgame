using System.Globalization;

namespace Endgame.Domain.Credits;

/// <summary>
/// A credit amount as a sentence shows it: at most two decimals with trailing zeros trimmed ("277.32", "12", "0.5"),
/// and an amount too small for that as "less than 0.01" rather than a misleading "0" (D44). Machine fields keep the
/// exact value; only words a person reads go through here.
/// </summary>
public static class CreditText
{
    public static string Format(decimal credits)
    {
        var rounded = decimal.Round(credits, 2, MidpointRounding.AwayFromZero);
        if (rounded == 0 && credits != 0)
        {
            return credits > 0 ? "less than 0.01" : "less than -0.01";
        }

        return rounded.ToString("#,0.##", CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// A figure as the console writes every number of credits (ARCH-011, <c>formatNumber</c>): from 10 whole and grouped
    /// ("1,840", "12"); under 10 up to two decimals ("7.47", "0.5"). Used where a sentence and a screen show the same figure,
    /// so the two never disagree (real-stack review 6, #1: "12.36" on the hire page against "12" on Home).
    /// </summary>
    public static string Figure(decimal credits) =>
        Math.Abs(credits) >= 10 ? decimal.Round(credits, 0, MidpointRounding.AwayFromZero).ToString("#,0", CultureInfo.InvariantCulture) : Format(credits);

    /// <summary>The value <see cref="Figure"/> shows: whole from 10, two decimals under it.</summary>
    public static decimal Shown(decimal credits) =>
        decimal.Round(credits, Math.Abs(credits) >= 10 ? 0 : 2, MidpointRounding.AwayFromZero);

    /// <summary>
    /// A total of figures that are shown beside it, as the sum of what is shown — each part rounded first — so "4,976 + 200"
    /// is never said to make 5,175 (real-stack review 8, #45: the total was rounded down from 5,175.6 on its own).
    /// </summary>
    public static decimal SumShown(params decimal[] parts)
    {
        ArgumentNullException.ThrowIfNull(parts);
        return parts.Sum(Shown);
    }

}
