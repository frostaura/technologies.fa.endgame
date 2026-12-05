using System.Text.Json.Nodes;
using Endgame.Runner.Execution;

namespace Endgame.Tests.Harness;

/// <summary>The people the factory hires are named from a pool, never with a name somebody in the organisation already has.</summary>
public sealed partial class WorkflowTests
{
    [Fact]
    public void Fresh_names_skip_every_name_already_taken_in_order_and_number_past_the_pool()
    {
        Assert.Equal(["Theo", "Nadia"], Workforce.FreshNames([], 2));
        Assert.Equal(["Ines", "Marek"], Workforce.FreshNames(["theo", "Nadia ", "Ada"], 2));
        // The same organisation always gives the same names.
        Assert.Equal(Workforce.FreshNames(["Theo"], 2), Workforce.FreshNames(["Theo"], 2));
        Assert.Equal(["Theo 2", "Nadia 2"], Workforce.FreshNames(Workforce.NamePool, 2));
    }

    [Theory]
    [InlineData("QA engineer", "a QA engineer")]
    [InlineData("qa engineer", "a QA engineer")]
    [InlineData("Qa engineer", "a QA engineer")]
    [InlineData("Software engineer", "a software engineer")]
    [InlineData("Engineer", "an engineer")]
    [InlineData("AI researcher", "an AI researcher")]
    [InlineData("seo specialist", "an SEO specialist")]
    [InlineData("UX designer", "a UX designer")]
    [InlineData("Market researcher", "a market researcher")]
    public void A_role_in_a_sentence_keeps_an_initialisms_capitals_and_is_said_by_its_letters(string role, string said)
    {
        // Console-small #36: "joins as a qa engineer" where everywhere else reads "QA engineer".
        Assert.Equal(said, Workforce.RoleWithArticle(role));
    }

    [Fact]
    public async Task A_second_project_does_not_get_another_Theo_and_Nadia()
    {
        var (cp, ws, dock) = BuildRun();
        // An earlier project's engineer and QA engineer, already in the organisation.
        foreach (var (key, name) in new[] { ("stage:build:frostaura/technologies/court-booking", "Theo"), ("stage:evaluate:frostaura/technologies/court-booking", "Nadia") })
        {
            cp.Hires[key] = new JsonObject { ["employeeId"] = Guid.NewGuid().ToString(), ["name"] = name, ["role"] = "Builder", ["scope"] = "frostaura/technologies/court-booking", ["status"] = "accepted" };
        }

        await RunBuildAsync(cp, new Factory().Model(), ws, dock);
        Assert.Equal("Ines", cp.Hires["stage:build:frostaura/technologies/recipe-box-for-families"]["name"]!.GetValue<string>());
        Assert.Equal("Marek", cp.Hires["stage:evaluate:frostaura/technologies/recipe-box-for-families"]["name"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_new_project_in_a_division_that_has_a_lead_reports_to_that_lead()
    {
        // Real #9: one project's engineers nested under Sol and another's did not — only a build that made the division
        // hired its lead and pointed its people at them. Every project's people now report to the division's lead.
        var (cp, ws, dock) = BuildRun();
        var sol = Guid.NewGuid();
        cp.Hires["division:frostaura/technologies"] = new JsonObject { ["employeeId"] = sol.ToString(), ["name"] = "Sol", ["role"] = "Division lead", ["scope"] = "frostaura/technologies", ["status"] = "accepted" };

        await RunBuildAsync(cp, new Factory().Model(), ws, dock);
        Assert.Equal(sol.ToString(), cp.Hires["stage:build:frostaura/technologies/recipe-box-for-families"]["reportsTo"]!.GetValue<string>());
        Assert.Equal(sol.ToString(), cp.Hires["stage:evaluate:frostaura/technologies/recipe-box-for-families"]["reportsTo"]!.GetValue<string>());
    }
}
