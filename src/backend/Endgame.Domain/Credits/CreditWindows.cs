namespace Endgame.Domain.Credits;

/// <summary>
/// The two windows every credit figure is read over, so figures shown side by side agree (real-stack review 5, #2: on
/// 1 December "spent this month 0.05" stood beside "46% under the estimate this month across 52 pieces", and the
/// run-out projection jumped from 143 to 51 months as a few hours of December were stretched to a month).
/// <list type="bullet">
/// <item><b>This month</b> is the calendar month in UTC, from its first instant up to now. Every figure labelled "this
/// month" — spent, its split, the budgets, the repairs not charged, the estimates scored — is read from it, and
/// nothing older: on the 1st it holds only the 1st.</item>
/// <item><b>The pace</b> is the average daily spend over the last <see cref="PaceDays"/> days, whole days ending now,
/// whatever month they fall in. The projection is one formula: balance ÷ that daily average, in months of
/// <see cref="DaysPerMonth"/> days. With fewer than <see cref="MinimumPaceDays"/> days of spending history there is no
/// pace to project, rather than a figure stretched from a few hours.</item>
/// </list>
/// </summary>
public static class CreditWindows
{
    /// <summary>The days the pace averages over.</summary>
    public const int PaceDays = 30;

    /// <summary>The least history the pace needs before it projects anything.</summary>
    public const int MinimumPaceDays = 7;

    /// <summary>The length of a month in the projection.</summary>
    public const decimal DaysPerMonth = 30m;

    /// <summary>The first instant of the calendar month (UTC) <paramref name="now"/> falls in.</summary>
    public static DateTimeOffset MonthStart(DateTimeOffset now) => new(now.UtcDateTime.Year, now.UtcDateTime.Month, 1, 0, 0, 0, TimeSpan.Zero);

    /// <summary>Where the pace's window opens: <see cref="PaceDays"/> days before <paramref name="now"/>.</summary>
    public static DateTimeOffset PaceStart(DateTimeOffset now) => now.AddDays(-PaceDays);

    /// <summary>
    /// The projection: how many months the balance lasts at the pace, or null when there is no pace to read — nothing
    /// spent in the window, or less than <see cref="MinimumPaceDays"/> days since the organisation first spent anything.
    /// The window is <see cref="PaceDays"/> days, or the days since that first spend when there are fewer. A balance at
    /// or below zero lasts 0 months.
    /// </summary>
    /// <param name="spentInWindow">Billable spend from <see cref="PaceStart"/> to now.</param>
    /// <param name="firstSpendAt">When the organisation first spent anything billable; null if it never has.</param>
    public static Pace Project(decimal balance, decimal spentInWindow, DateTimeOffset? firstSpendAt, DateTimeOffset now)
    {
        if (firstSpendAt is not { } first || spentInWindow <= 0)
        {
            return new Pace(null, null, PaceDays);
        }

        var history = (decimal)(now - first).TotalDays;
        if (history < MinimumPaceDays)
        {
            return new Pace(null, null, PaceDays);
        }

        var days = Math.Min(PaceDays, (int)Math.Floor(history));
        var daily = spentInWindow / days;
        var months = balance <= 0 ? 0m : decimal.Round(balance / daily / DaysPerMonth, 1);
        return new Pace(months, decimal.Round(daily, 4), days);
    }
}

/// <param name="MonthsLeft">The balance ÷ the daily average, in months; null when there is no pace to read.</param>
/// <param name="DailyCredits">The average daily spend over the window; null when there is no pace to read.</param>
/// <param name="Days">The days the average is over.</param>
public sealed record Pace(decimal? MonthsLeft, decimal? DailyCredits, int Days);
