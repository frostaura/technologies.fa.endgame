using Endgame.Infrastructure.Platform;

namespace Endgame.Tests.Domain;

/// <summary>Real-stack review 6, #44: a budget notice from 27 November still said "this month" on 1 December.</summary>
public sealed class NotificationMonthTests
{
    [Fact]
    public void A_budget_notice_names_its_month() =>
        Assert.Equal("November 2026", NotificationSweep.MonthName(new DateTimeOffset(2026, 11, 27, 20, 10, 0, TimeSpan.Zero)));
}
