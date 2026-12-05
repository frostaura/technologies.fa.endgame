using System.Net.Http.Json;
using Endgame.Tests.Fixtures;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// v17 founder decision: one engineer per project by default; the owner shares one by moving that engineer up to the division.
/// Moving up is the reassign the console offers as "Share with the division"; once there, the engineer covers every project in
/// the division and the factory proposes nobody new for them.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class SharedEngineerTests(PostgresServer postgres) : IAsyncLifetime
{
    private ControlPlaneApp app = null!;
    private HttpClient owner = null!;
    private HttpClient service = null!;

    public async Task InitializeAsync()
    {
        app = await ControlPlaneApp.StartAsync(postgres);
        owner = await app.OwnerWithOrganisationAsync();
        await owner.DivisionAsync("frostaura", "technologies");
        await owner.ProjectAsync("frostaura/technologies", "squash");
        await owner.ProjectAsync("frostaura/technologies", "ladder");
        service = app.Internal();
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private object Need(string project) => new
    {
        scope = $"frostaura/technologies/{project}",
        trigger = "stage",
        needKey = $"stage:build:frostaura/technologies/{project}",
        reason = $"{project} is entering its build.",
        name = "Theo",
        role = "Software engineer",
        jobDescription = new { mandate = "Build it.", modelTier = "build" },
        expectedMonthlyCredits = 1_000_000m,
    };

    [Fact]
    public async Task An_engineer_moved_up_to_the_division_covers_its_other_projects_and_nobody_new_is_proposed()
    {
        var theo = (await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/employees", new { scope = "frostaura/technologies/squash", name = "Theo", role = "Software engineer" })))["id"]!.GetValue<string>();

        // By default each project gets its own: Ladder's need is a proposal of its own.
        var own = await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/hires", Need("ladder")));
        Assert.Equal("proposed", own["hire"]!["status"]!.GetValue<string>());

        // The owner shares Theo: moved up to Technologies, as the console's "Share with the division" does.
        var moved = await ControlPlaneApp.Ok(owner.PostAsJsonAsync($"/api/employees/{theo}/reassign", new { scope = "frostaura/technologies" }));
        Assert.Equal("frostaura/technologies", moved["scope"]!.GetValue<string>());

        // Ladder's need is now met by Theo: its open proposal is withdrawn and nothing new is proposed.
        var covered = await ControlPlaneApp.Ok(service.PostAsJsonAsync("/internal/hires", Need("ladder")));
        Assert.Equal(theo, covered["hire"]!["employeeId"]!.GetValue<string>());
        Assert.False(covered["created"]!.GetValue<bool>());
        var open = (await ControlPlaneApp.Ok(owner.GetAsync("/api/hires?scope=frostaura&status=proposed"))).AsArray();
        Assert.Empty(open);
    }
}
