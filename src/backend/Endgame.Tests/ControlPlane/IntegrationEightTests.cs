using System.Net.Http.Json;
using Endgame.Harness.Platform;
using Endgame.Infrastructure.Platform;
using Endgame.Tests.Fixtures;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// Round eight's integration: what the console needed from the control plane to say one thing in one place — where each need
/// waits, so home shows only what waits at the place chosen (console-desktop 7 #2); whether an app can be deleted, so Delete
/// is never confirmed and then refused (console-small 15); where an app's idle minutes were set (real-stack 7 #11); and a
/// verdict refused over a red line worded as the refusal it is (console-desktop 7 #8).
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class IntegrationEightTests(PostgresServer postgres) : IAsyncLifetime
{
    private const string Division = "frostaura/community";
    private const string Seats = "frostaura/community/dive-seat-sheet";
    private ControlPlaneApp app = null!;
    private HttpClient owner = null!;
    private HttpClient service = null!;
    private ControlPlaneClient runner = null!;
    private Guid seatsApp;

    public async Task InitializeAsync()
    {
        app = await ControlPlaneApp.StartAsync(postgres);
        owner = await app.OwnerWithOrganisationAsync();
        await owner.DivisionAsync("frostaura", "community", "Community");
        await owner.ProjectAsync(Division, "dive-seat-sheet", "Dive Seat Sheet");
        seatsApp = await owner.AppAsync(Seats, "web", "Dive Seat Sheet");
        service = app.Internal();
        runner = new ControlPlaneClient(app.Internal());
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private async Task<Guid> RunAsync(string scope, string kind, string title) =>
        Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/runs", new { scope, kind, title })))["id"]!.GetValue<string>());

    [Fact]
    public async Task Every_need_says_where_it_waits()
    {
        var change = await RunAsync($"{Seats}/web", "task", "Change Dive Seat Sheet");
        await runner.LeaseAsync(change, "runner-test", 120, CancellationToken.None);
        await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/approvals", new { runId = change, title = "Make Dive Seat Sheet public?", detail = "Anyone could open it." }));

        var need = (await ControlPlaneApp.Ok(owner.GetAsync("/api/tree")))["needsYou"]!.AsArray().Single(n => n!["kind"]!.GetValue<string>() == "approval")!;
        Assert.Equal($"{Seats}/web", need["scope"]!.GetValue<string>());
    }

    [Fact]
    public async Task An_app_is_deletable_only_while_nothing_hangs_off_it_and_reading_it_changes_nothing()
    {
        var empty = await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{seatsApp}"));
        Assert.True(empty["deletable"]!.GetValue<bool>());
        // Asking was a delete tried and rolled back: the app is still there.
        Assert.Equal("Dive Seat Sheet", (await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{seatsApp}")))["name"]!.GetValue<string>());

        await RunAsync($"{Seats}/web", "task", "Change Dive Seat Sheet");
        Assert.False((await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{seatsApp}")))["deletable"]!.GetValue<bool>());
    }

    [Fact]
    public async Task An_apps_idle_minutes_say_where_they_were_set()
    {
        Assert.Null((await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{seatsApp}")))["idleMinutesSetAt"]);
        await owner.SetAsync(Division, "setting", "sleep.idle_minutes", 30);
        var read = await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{seatsApp}"));
        Assert.Equal(30, read["idleMinutes"]!.GetValue<int>());
        Assert.Equal(Division, read["idleMinutesSetAt"]!.GetValue<string>());
    }

    [Fact]
    public void A_verdict_refused_over_a_red_line_is_worded_as_the_refusal()
    {
        Assert.Equal("Refused over a red line: Track where staff go", NotificationService.VerdictTitle("Track where staff go", "surveillance"));
        Assert.Equal("A verdict is waiting: Track where staff go", NotificationService.VerdictTitle("Track where staff go", null));
    }
}
