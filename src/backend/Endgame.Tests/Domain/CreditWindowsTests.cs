using Endgame.Domain.Credits;

namespace Endgame.Tests.Domain;

/// <summary>
/// Every "this month" figure is read over one calendar month in UTC, and the run-out projection over one stated window
/// (real-stack review 5, #2, seen on 1 December: "spent this month 0.05" beside November's estimates, and a projection
/// that jumped from 143 to 51 months as a few hours of December were stretched to a month).
/// </summary>
public sealed class CreditWindowsTests
{
    // The morning the reviewer looked: 1 December, with all of November's spending behind it.
    private static readonly DateTimeOffset FirstOfDecember = new(2026, 12, 1, 9, 30, 0, TimeSpan.Zero);

    [Fact]
    public void This_month_on_the_first_is_the_first_alone()
    {
        Assert.Equal(new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero), CreditWindows.MonthStart(FirstOfDecember));
        // November's last evening is last month, whatever the clock's own offset says.
        Assert.Equal(new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero), CreditWindows.MonthStart(new DateTimeOffset(2026, 11, 30, 23, 59, 0, TimeSpan.Zero)));
        Assert.Equal(new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero), CreditWindows.MonthStart(new DateTimeOffset(2026, 12, 1, 1, 0, 0, TimeSpan.FromHours(1))));
        Assert.Equal(new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero), CreditWindows.MonthStart(new DateTimeOffset(2026, 12, 1, 1, 0, 0, TimeSpan.FromHours(3))));
    }

    [Fact]
    public void The_pace_on_the_first_reads_the_last_thirty_days_not_a_few_hours_of_the_new_month()
    {
        Assert.Equal(FirstOfDecember.AddDays(-30), CreditWindows.PaceStart(FirstOfDecember));
        // 15 credits over the last 30 days (most of it in November), 4,977 left: 4,977 ÷ 0.5 a day ÷ 30 = 331.8 months.
        var pace = CreditWindows.Project(4_977m, 15m, new DateTimeOffset(2026, 9, 1, 0, 0, 0, TimeSpan.Zero), FirstOfDecember);
        Assert.Equal(30, pace.Days);
        Assert.Equal(0.5m, pace.DailyCredits);
        Assert.Equal(331.8m, pace.MonthsLeft);
    }

    [Fact]
    public void A_little_more_spent_moves_the_projection_a_little_never_from_143_to_51()
    {
        var first = new DateTimeOffset(2026, 9, 1, 0, 0, 0, TimeSpan.Zero);
        var before = CreditWindows.Project(4_977m, 15.05m, first, FirstOfDecember).MonthsLeft!.Value;
        var after = CreditWindows.Project(4_976.91m, 15.14m, first, FirstOfDecember.AddHours(3)).MonthsLeft!.Value;
        Assert.True(Math.Abs(before - after) / before < 0.01m, $"{before} → {after}");
    }

    [Fact]
    public void A_young_organisation_averages_over_the_days_it_has()
    {
        // Ten days of history, 20 credits: 2 a day; 600 left lasts 10 months.
        var pace = CreditWindows.Project(600m, 20m, FirstOfDecember.AddDays(-10), FirstOfDecember);
        Assert.Equal(10, pace.Days);
        Assert.Equal(2m, pace.DailyCredits);
        Assert.Equal(10m, pace.MonthsLeft);
    }

    [Fact]
    public void Too_little_history_or_nothing_spent_is_no_pace_at_all()
    {
        Assert.Null(CreditWindows.Project(500m, 3m, FirstOfDecember.AddDays(-2), FirstOfDecember).MonthsLeft);
        Assert.Null(CreditWindows.Project(500m, 0m, FirstOfDecember.AddDays(-90), FirstOfDecember).MonthsLeft);
        Assert.Null(CreditWindows.Project(500m, 0m, null, FirstOfDecember).MonthsLeft);
    }

    [Fact]
    public void A_balance_at_or_below_zero_lasts_no_months() =>
        Assert.Equal(0m, CreditWindows.Project(-20m, 30m, FirstOfDecember.AddDays(-60), FirstOfDecember).MonthsLeft);
}
