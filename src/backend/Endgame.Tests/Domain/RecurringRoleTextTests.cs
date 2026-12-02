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

    /// <summary>Real-stack review 7, #3: four cards read "Hire Theo as Software engineer?" for four projects.</summary>
    [Fact]
    public void The_same_role_waiting_in_several_places_names_each_place_and_one_alone_does_not()
    {
        var (a, b, c) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        var places = HireText.PlacesToName([(a, "Software engineer", "Dive Seat Sheet"), (b, "software engineer ", "Compressor Service Log"), (c, "QA engineer", "Dive Seat Sheet")]);
        Assert.Equal("Hire Theo as Software engineer for Dive Seat Sheet?", HireText.Question("Theo", "Software engineer", places[a]));
        Assert.Equal("Hire Theo as Software engineer for Compressor Service Log?", HireText.Question("Theo", "Software engineer", places[b]));
        Assert.Equal("Hire Nadia as QA engineer?", HireText.Question("Nadia", "QA engineer", places[c]));
        Assert.Equal("Hire a Gap researcher for Community?", HireText.Question("Gap researcher", "Gap researcher", "Community"));
    }

    /// <summary>Real-stack review 7, #19: what became of a role-named proposal is said once too.</summary>
    [Theory]
    [InlineData("Gap researcher", "Gap researcher", true, false, "A Gap researcher was hired")]
    [InlineData("Gap researcher", "Gap researcher", false, true, "Hiring a Gap researcher was withdrawn")]
    [InlineData("Analyst", "analyst", false, false, "An analyst was not hired")]
    [InlineData("Theo", "Software engineer", false, true, "Hiring Theo as Software engineer was withdrawn")]
    public void What_became_of_a_proposal_is_said_as_its_question_was(string name, string role, bool accepted, bool withdrawn, string said) =>
        Assert.Equal(said, HireText.Outcome(name, role, accepted, withdrawn));

    /// <summary>Real-stack review 7, #2: "168.2 hours measured in the last 14 days" — 168.2 hours is 7 days.</summary>
    [Theory]
    [InlineData(168.2, "the last 8 days")]
    [InlineData(168.0, "the last 7 days")]
    [InlineData(20.0, "the last day")]
    [InlineData(400.0, "the last 14 days")]
    public void The_measured_window_is_the_span_the_hours_cover(double hoursAgo, string said)
    {
        var now = new DateTimeOffset(2026, 11, 26, 12, 0, 0, TimeSpan.Zero);
        Assert.Equal(said, Endgame.Infrastructure.Platform.HostingMeter.MeasuredWindow(now.AddHours(-hoursAgo), now));
    }

    /// <summary>Real-stack review 7, #14: "Security review · Security review passed" said the speaker twice.</summary>
    [Theory]
    [InlineData(true, 0, 0, "Nothing found that blocks publishing")]
    [InlineData(false, 0, 1, "Nothing blocks publishing; a document is corrected")]
    [InlineData(false, 1, 0, "Found 1 problem that blocks publishing")]
    [InlineData(false, 3, 0, "Found 3 problems that block publishing")]
    public void A_security_review_line_says_what_it_found_and_not_who_it_is(bool passed, int count, int documents, string said)
    {
        Assert.Equal(said, Endgame.Runner.Workflows.BuildWorkflow.SecurityHeading(passed, count, documents));
        Assert.DoesNotContain("Security review", said, StringComparison.Ordinal);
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
