using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Endgame.Harness.Platform;
using Endgame.Tests.Fixtures;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// Real #45: New idea said "Only 1 piece of work scored so far" while Iris's page counted 15 scored estimates. New idea read the
/// credits page's estimates — this calendar month, every employee — and Iris's page all of hers. The credits answer now carries
/// the researcher's own record (<c>research</c>), read exactly as their track record reads it, and New idea shows that.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class ResearchEstimatesTests(PostgresServer postgres) : IAsyncLifetime
{
    private ControlPlaneApp app = null!;
    private HttpClient owner = null!;
    private HttpClient service = null!;
    private ControlPlaneClient runner = null!;

    public async Task InitializeAsync()
    {
        app = await ControlPlaneApp.StartAsync(postgres);
        owner = await app.OwnerWithOrganisationAsync();
        service = app.Internal();
        runner = new ControlPlaneClient(app.Internal());
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private async Task<Guid> HireAsync(string name, string role) =>
        Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/employees", new { scope = "frostaura", name, role })))["id"]!.GetValue<string>());

    private async Task<Guid> ScoredAsync(Guid employee, string kind, decimal expected, decimal actual)
    {
        var run = Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/runs", new { scope = "frostaura", kind, title = "Research an idea", employeeId = employee })))["id"]!.GetValue<string>());
        await runner.AppendAsync(run, null, [new("estimate.scored", new JsonObject { ["expectedCredits"] = expected, ["actualCredits"] = actual })], CancellationToken.None);
        return run;
    }

    [Fact]
    public async Task New_idea_and_the_researchers_page_count_the_same_scored_pieces()
    {
        var iris = await HireAsync("Iris", "Market researcher");
        var ada = await HireAsync("Ada", "Software engineer");
        var older = new List<Guid>();
        for (var i = 0; i < 4; i++)
        {
            older.Add(await ScoredAsync(iris, "research", 10m, 4m + i));
        }

        await ScoredAsync(iris, "research", 10m, 9.5m);
        await ScoredAsync(ada, "build", 100m, 120m);

        // Four of Iris's pieces were scored two months ago: outside the credits page's month.
        // (Straight to the database, its append-only trigger set aside for this one session: a test fixture, never the platform.)
        await using (var connection = new Npgsql.NpgsqlConnection(app.ConnectionString))
        {
            await connection.OpenAsync();
            await using var command = new Npgsql.NpgsqlCommand("SET session_replication_role = replica; UPDATE run_events SET at = at - interval '60 days' WHERE run_id = ANY(@runs) AND type = 'estimate.scored'", connection);
            command.Parameters.AddWithValue("runs", older.ToArray());
            Assert.Equal(4, await command.ExecuteNonQueryAsync());
        }

        var credits = await ControlPlaneApp.Ok(owner.GetAsync("/api/credits?scope=frostaura"));
        // The month's figure, every employee: one of Iris's and Ada's build.
        Assert.Equal(2, credits["estimates"]!["pieces"]!.GetValue<int>());

        var research = credits["research"]!;
        Assert.Equal(iris.ToString(), research["employeeId"]!.GetValue<string>());
        Assert.Equal("Iris", research["name"]!.GetValue<string>());
        var track = await ControlPlaneApp.Ok(owner.GetAsync($"/api/employees/{iris}/track-record"));
        Assert.Equal(5, research["estimates"]!["pieces"]!.GetValue<int>());
        Assert.True(JsonNode.DeepEquals(track["estimates"], research["estimates"]), $"{track["estimates"]} vs {research["estimates"]}");
    }

    [Fact]
    public async Task With_nobody_researching_there_is_no_research_record()
    {
        var credits = await ControlPlaneApp.Ok(owner.GetAsync("/api/credits?scope=frostaura"));
        Assert.Null(credits["research"]);
    }
}
