using System.Net.Http.Json;
using Endgame.Domain.Workforce;
using Endgame.Tests.Fixtures;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// v17, "every project's engineer is Theo": the platform names the people it hires distinctly within an organisation — never
/// a name a live employee or an open proposal there holds — from a pool large enough that a number is needed only once the
/// pool is used up. A name a person chose is kept, and nobody already hired is renamed.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class EmployeeNamingTests(PostgresServer postgres) : IAsyncLifetime
{
    private ControlPlaneApp app = null!;
    private HttpClient owner = null!;
    private HttpClient service = null!;

    public async Task InitializeAsync()
    {
        app = await ControlPlaneApp.StartAsync(postgres);
        owner = await app.OwnerWithOrganisationAsync();
        await owner.DivisionAsync("frostaura", "technologies");
        foreach (var project in new[] { "squash", "ladder", "dives" })
        {
            await owner.ProjectAsync("frostaura/technologies", project);
        }

        service = app.Internal();
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private static object Need(string project, string name, string role = "Software engineer", decimal expected = 1_000_000m) => new
    {
        scope = $"frostaura/technologies/{project}",
        trigger = "stage",
        needKey = $"stage:{role}:{project}",
        reason = $"{project} is entering its build.",
        name,
        role,
        jobDescription = new { mandate = "Build it.", modelTier = "build" },
        // More than the organisation can afford, so each stays an open proposal holding its name.
        expectedMonthlyCredits = expected,
    };

    private async Task<string> RaiseAsync(object need) =>
        (await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/hires", need)))["hire"]!["name"]!.GetValue<string>();

    [Fact]
    public async Task A_second_project_asking_for_Theo_gets_the_next_free_name_and_an_open_proposal_holds_its_name()
    {
        Assert.Equal("Theo", await RaiseAsync(Need("squash", "Theo")));
        // The first is still only proposed: its name is held all the same.
        Assert.Equal("Nadia", await RaiseAsync(Need("ladder", "Theo")));
        Assert.Equal("Ines", await RaiseAsync(Need("dives", "Theo")));
        // A fixed name the platform asks for ("Sol", "Iris") is kept while it is free, and made distinct once it is not.
        Assert.Equal("Sol", await RaiseAsync(Need("squash", "Sol", "Division lead")));
        Assert.Equal("Marek", await RaiseAsync(Need("ladder", "Sol", "Division lead")));
    }

    [Fact]
    public async Task A_live_employees_name_is_never_reused_but_a_released_ones_is_and_nobody_is_renamed()
    {
        var theo = Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/employees", new { scope = "frostaura/technologies/squash", name = "Theo", role = "Software engineer" })))["id"]!.GetValue<string>());
        Assert.Equal("Nadia", await RaiseAsync(Need("ladder", "Theo")));

        await ControlPlaneApp.Ok(owner.PostAsync($"/api/employees/{theo}/release", null));
        Assert.Equal("Theo", await RaiseAsync(Need("dives", "Theo")));
        // The released Theo kept his name.
        Assert.Equal("Theo", (await ControlPlaneApp.Ok(owner.GetAsync($"/api/employees/{theo}")))["employee"]!["name"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_name_a_person_chooses_is_kept_even_when_someone_already_goes_by_it()
    {
        await RaiseAsync(Need("squash", "Theo"));
        var hire = await ControlPlaneApp.Created(owner.PostAsJsonAsync("/api/hires", new
        {
            scope = "frostaura/technologies/ladder",
            reason = "I want a second pair of hands on Ladder.",
            name = "Theo",
            role = "Software engineer",
            jobDescription = new { mandate = "Build Ladder.", modelTier = "build" },
            expectedMonthlyCredits = 1_000_000m,
        }));
        Assert.Equal("Theo", hire["name"]!.GetValue<string>());
    }

    [Fact]
    public void Names_come_from_the_pool_in_order_and_take_a_number_only_once_it_is_used_up()
    {
        Assert.True(EmployeeNames.Pool.Count >= 60);
        Assert.Equal(EmployeeNames.Pool.Count, EmployeeNames.Pool.Distinct(StringComparer.OrdinalIgnoreCase).Count());
        Assert.Equal("Theo", EmployeeNames.Distinct("Theo", ["Nadia"]));
        Assert.Equal("Nadia", EmployeeNames.Distinct("Theo", [" theo "]));
        Assert.Equal("Sol", EmployeeNames.Distinct("Sol", EmployeeNames.Pool));
        Assert.Equal("Sol 2", EmployeeNames.Distinct("Sol", [.. EmployeeNames.Pool, "Sol"]));
        Assert.Equal("Theo 3", EmployeeNames.Distinct("Theo", [.. EmployeeNames.Pool, "Theo 2"]));
        Assert.Equal(["Theo", "Nadia"], EmployeeNames.Fresh([], 2));
        Assert.Equal(["Ines", "Marek"], EmployeeNames.Fresh(["theo", "Nadia "], 2));
        Assert.Equal(["Theo 2"], EmployeeNames.Fresh(EmployeeNames.Pool, 1));
        var many = EmployeeNames.Fresh([], EmployeeNames.Pool.Count + 3);
        Assert.Equal(many.Count, many.Distinct(StringComparer.OrdinalIgnoreCase).Count());
    }

    [Fact]
    public async Task The_runner_is_told_the_name_the_hire_was_given()
    {
        await RaiseAsync(Need("squash", "Theo"));
        var runner = new Endgame.Harness.Platform.ControlPlaneClient(app.Internal());
        var outcome = await runner.RaiseHireAsync("frostaura/technologies/ladder", "stage", "stage:build:ladder", "Ladder is entering its build.", "Theo", "Software engineer",
            "Build it.", [], [], 1_000_000m, "build", null, null, CancellationToken.None);
        Assert.Equal("Nadia", outcome.Name);
    }
}
