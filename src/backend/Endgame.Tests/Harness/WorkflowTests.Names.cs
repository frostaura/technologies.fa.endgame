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
}
