using Endgame.Domain;
using Endgame.Domain.Credits;
using Endgame.Infrastructure.Tree;

namespace Endgame.Tests.Domain;

/// <summary>Real-stack review 8: words the console was given that read wrong, on the review's own inputs.</summary>
public sealed class RealStackEightWordsTests
{
    /// <summary>#15: run 81b029f2 spent 18.511679 against 15 and read "Stopped at 19 of 15"; cafe1c2e 32.19 of 15; d09672a3 27.17 of 16.</summary>
    [Theory]
    [InlineData("failed", false, 18.511679, 15, "Stopped after 19 credits (estimate 15)", true)]
    [InlineData("failed", false, 32.193106, 15, "Stopped after 32 credits (estimate 15)", true)]
    [InlineData("failed", false, 27.168893, 16, "Stopped after 27 credits (estimate 16)", true)]
    [InlineData("failed", true, 7.4649, 12, "Stopped when the budget ran out, after 7.46 credits (estimate 12)", false)]
    [InlineData("cancelled", false, 0.36652, 20, "Cancelled after 0.37 credits (estimate 20)", false)]
    [InlineData("failed", false, 1, null, "Stopped after 1 credit", false)]
    public void A_stopped_run_says_what_it_spent_against_its_estimate(string status, bool budget, double spent, int? estimate, string words, bool over)
    {
        var stopped = StoppedView.Of(status, budget, (decimal)spent, estimate)!;
        Assert.Equal(words, stopped.Words);
        Assert.Equal(over, stopped.OverEstimate);
        Assert.DoesNotContain(" of ", stopped.Words, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("succeeded")]
    [InlineData("running")]
    public void A_run_that_did_not_stop_has_no_stop(string status) => Assert.Null(StoppedView.Of(status, false, 3m, 5m));

    /// <summary>#49: runs 389f7276, 7a387684 and d162918c still said "the factory".</summary>
    [Theory]
    [InlineData("The factory proposes hiring Theo as a software engineer, at up to 800 credits a month.", "Endgame proposes hiring Theo as a software engineer, at up to 800 credits a month.")]
    [InlineData("I have asked the factory to change Compressor Service Log.", "I have asked Endgame’s builders to change Compressor Service Log.")]
    [InlineData("It could not be shown working in a way the factory’s own check can verify.", "It could not be shown working in a way Endgame’s own check can verify.")]
    [InlineData("The checker found it working, the factory's own reading of its calls disagreed twice.", "The checker found it working, Endgame's own reading of its calls disagreed twice.")]
    [InlineData("Who may open an app is a person's decision, never a change the factory makes.", "Who may open an app is a person's decision, never a change Endgame’s builders make.")]
    [InlineData("It waits for you. The factory tried to hire a researcher.", "It waits for you. Endgame tried to hire a researcher.")]
    [InlineData("A factory floor log for the club.", "A factory floor log for the club.")]
    public void An_older_run_never_says_the_factory(string stored, string said)
    {
        Assert.Equal(said, PlainWords.WithoutFactory(stored));
        Assert.DoesNotContain("the factory", PlainWords.WithoutFactory(stored), StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>#45: "5,175 overdraft included" beside a balance of 4,976 and an overdraft of 200: the total was rounded on its own.</summary>
    [Theory]
    [InlineData(4975.6, 200, 5176)]
    [InlineData(4975.4, 200, 5175)]
    [InlineData(7.456, 0.5, 7.96)]
    public void A_total_is_the_sum_of_the_parts_as_they_are_shown(double balance, double overdraft, double total)
    {
        var sum = CreditText.SumShown((decimal)balance, (decimal)overdraft);
        Assert.Equal((decimal)total, sum);
        Assert.Equal(CreditText.Shown((decimal)balance) + CreditText.Shown((decimal)overdraft), sum);
    }
}
