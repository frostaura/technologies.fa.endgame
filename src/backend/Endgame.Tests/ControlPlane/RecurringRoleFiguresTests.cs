using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Endgame.Domain.Credits;
using Endgame.Domain.Workforce;
using Endgame.Tests.Fixtures;
using Microsoft.Extensions.DependencyInjection;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// Real-stack review 6, #1: one contractor history told three ways — Home and the hire page "3 contractors briefed, 12
/// credits" (12.36 on the hire page), the Hiring panel "Briefed 12 times, 23 credits". A waiting promotion's reason was
/// written once, when it was raised, and rounded its own way. Now its figures are read as they stand from the one source
/// the panel reads (<see cref="RecurringRoleFigures"/>), in one unit, one window and the console's number rule.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class RecurringRoleFiguresTests(PostgresServer postgres) : IAsyncLifetime
{
    private const string Project = "frostaura/technologies/squash";
    private const string Role = "Gap researcher";
    private ControlPlaneApp app = null!;
    private HttpClient owner = null!;
    private HttpClient service = null!;
    private Guid ada;

    public async Task InitializeAsync()
    {
        app = await ControlPlaneApp.StartAsync(postgres);
        owner = await app.OwnerWithOrganisationAsync();
        await owner.DivisionAsync("frostaura", "technologies");
        await owner.ProjectAsync("frostaura/technologies", "squash");
        await owner.SetAsync("frostaura", "setting", "autonomy", "checkpoints");
        await owner.SetAsync("frostaura", "setting", "checkpoint.hire", true);
        service = app.Internal();
        ada = Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/employees", new { scope = "frostaura", name = "Ada", role = "Researcher", modelTier = "build" })))["id"]!.GetValue<string>());
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private async Task BriefAsync(bool finish)
    {
        var run = Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/runs", new { scope = Project, kind = "research", title = "Research gaps" })))["id"]!.GetValue<string>());
        var contractor = (await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/contractors", new { scope = Project, briefedBy = ada, role = Role, name = $"{Role} (contractor)", brief = "Find the gaps.", runId = run })))["id"]!.GetValue<string>();
        if (finish)
        {
            await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/contractors/{contractor}/finish", new { runId = run, learned = Array.Empty<object>() }));
        }
    }

    private static (int Times, string Credits) Figures(string sentence)
    {
        var m = Regex.Match(sentence, @"briefed (\d+) times? (?:here|at [^,]+?) in the last 30 days, costing ([\d,.]+|less than 0\.01) credits?", RegexOptions.IgnoreCase);
        Assert.True(m.Success, sentence);
        return (int.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture), m.Groups[2].Value);
    }

    [Fact]
    public async Task The_hire_page_Home_and_the_Hiring_panel_tell_one_history_after_more_briefings()
    {
        for (var i = 0; i < WorkforceLimits.PromotionThreshold; i++)
        {
            await BriefAsync(finish: true);
        }

        // The notice is raised now, with the figures as they stand when it is (real-stack review 8, #3).
        await app.Services.GetRequiredService<Endgame.Infrastructure.Platform.NotificationSweep>().RunOnceAsync(CancellationToken.None);

        // Briefed again after the proposal was raised, one still working: the proposal's figures follow.
        await BriefAsync(finish: true);
        await BriefAsync(finish: false);

        var hire = (await ControlPlaneApp.Ok(owner.GetAsync("/api/hires?scope=frostaura&status=proposed"))).AsArray().Single()!;
        var page = await ControlPlaneApp.Ok(owner.GetAsync($"/api/hires/{hire["id"]!.GetValue<string>()}"));
        var need = (await ControlPlaneApp.Ok(owner.GetAsync("/api/tree")))["needsYou"]!.AsArray().Single(n => n!["kind"]!.GetValue<string>() == "hire")!;
        var panel = (await ControlPlaneApp.Ok(owner.GetAsync("/api/employees/recurring-roles?scope=frostaura"))).AsArray().Single()!;

        var (times, credits) = Figures(page["reason"]!.GetValue<string>());
        Assert.Equal(WorkforceLimits.PromotionThreshold + 2, times);
        Assert.Equal((times, credits), Figures(need["detail"]!.GetValue<string>()));
        Assert.Equal(times, panel["contractors"]!.GetValue<int>());
        Assert.Equal(CreditText.Figure(panel["costCredits"]!.GetValue<decimal>()), credits);
        Assert.Equal($"Hire a {Role}?", need["title"]!.GetValue<string>());

        // Real-stack review 8, #3: the notice raised with the proposal said "8 … briefed" while Home said "briefed 12 times".
        // Raised after PromotionThreshold briefings, it reads the same figures as Home now.
        var notice = (await ControlPlaneApp.Ok(owner.GetAsync("/api/notifications")))["notifications"]!.AsArray()
            .Single(n => n!["kind"]!.GetValue<string>() == "hire" && n["subject"]?["id"]?.GetValue<string>() == hire["id"]!.GetValue<string>())!;
        Assert.Equal((times, credits), Figures(notice["detail"]!.GetValue<string>()));
        Assert.Equal(need["detail"]!.GetValue<string>(), notice["detail"]!.GetValue<string>());
    }
}
