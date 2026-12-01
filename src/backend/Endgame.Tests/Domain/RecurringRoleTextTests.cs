using Endgame.Domain.Credits;
using Endgame.Infrastructure.Work;

namespace Endgame.Tests.Domain;

/// <summary>One sentence, one unit and one rounding for a recurring role's history (real-stack review 6, #1 and #15).</summary>
public sealed class RecurringRoleTextTests
{
    [Theory]
    [InlineData(12.36, "12")]
    [InlineData(1840.4, "1,840")]
    [InlineData(7.468, "7.47")]
    [InlineData(0.5, "0.5")]
    public void A_figure_follows_the_consoles_one_number_rule(double credits, string shown) =>
        Assert.Equal(shown, CreditText.Figure((decimal)credits));

    [Fact]
    public void A_promotion_reason_says_times_the_window_and_the_rounded_cost() =>
        Assert.Equal(
            "Gap researcher contractors were briefed 12 times here in the last 30 days, costing 23 credits. Standing work is cheaper, and better remembered, done by an employee.",
            RecurringRoleFigures.PromotionReason("Gap researcher", 12, 23.4m));

    [Fact]
    public void A_role_that_is_a_contractor_is_not_said_twice() =>
        Assert.StartsWith("Data contractors were briefed 1 time here", RecurringRoleFigures.Briefed("Data contractor", 1, 1m), StringComparison.Ordinal);

    [Fact]
    public void A_proposal_named_after_its_role_is_asked_once()
    {
        Assert.Equal("Hire a Gap researcher?", HireText.Question("Gap researcher", "Gap researcher"));
        Assert.Equal("Hire an analyst?", HireText.Question("Analyst", "analyst"));
        Assert.Equal("Hire Theo as Software engineer?", HireText.Question("Theo", "Software engineer"));
    }
}

/// <summary>console-desktop 6 #33: FrostAura at a balance of 0 with no overdraft was tagged "In credit".</summary>
public sealed class OrganisationStandingTests
{
    [Theory]
    [InlineData(1840, 800, "in-credit")]
    [InlineData(0, 0, "at-limit")]
    [InlineData(0, 200, "at-zero")]
    [InlineData(-212, 500, "overdrawn")]
    [InlineData(-300, 300, "at-limit")]
    public void Is_in_credit_only_above_zero(decimal balance, decimal overdraft, string standing) =>
        Assert.Equal(standing, Endgame.Infrastructure.Credits.OperatorOverview.Standing(balance, overdraft));
}
