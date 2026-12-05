using Endgame.Edge.Runtime;
using Endgame.Hosting.Contracts;
using DockRuntime = Endgame.Dock.Apps.AppRuntime;

namespace Endgame.Tests.Hosting;

/// <summary>
/// v17, assumptions entry 49: a crashed app was down until a visit woke it. Dock now starts it again once after a short pause,
/// at most three times in any rolling hour; past that it stays down, a wake is refused, and its owner is told.
/// </summary>
public sealed class CrashRestartTests
{
    private static readonly DateTimeOffset T = new(2026, 12, 5, 9, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Three_restarts_in_an_hour_then_the_app_stays_down_until_someone_starts_it()
    {
        var runtime = new DockRuntime();
        Assert.Equal(new CrashRestart(true, 1, 3, 30), runtime.DecideRestart(T, 3, 30));
        Assert.Equal(new CrashRestart(true, 2, 3, 30), runtime.DecideRestart(T.AddMinutes(10), 3, 30));
        Assert.Equal(new CrashRestart(true, 3, 3, 30), runtime.DecideRestart(T.AddMinutes(20), 3, 30));
        Assert.False(runtime.KeptDown);

        Assert.Equal(new CrashRestart(false, 3, 3, 0), runtime.DecideRestart(T.AddMinutes(30), 3, 30));
        Assert.True(runtime.KeptDown);
        // Kept down stays kept down, even once the hour has rolled past the first restarts: a person decides.
        Assert.False(runtime.DecideRestart(T.AddHours(2), 3, 30).Scheduled);

        runtime.Started();
        Assert.False(runtime.KeptDown);
        Assert.Equal(new CrashRestart(true, 1, 3, 30), runtime.DecideRestart(T.AddHours(2), 3, 30));
    }

    [Fact]
    public void The_hour_rolls_restarts_older_than_an_hour_no_longer_count()
    {
        var runtime = new DockRuntime();
        runtime.DecideRestart(T, 3, 30);
        runtime.DecideRestart(T.AddMinutes(50), 3, 30);
        runtime.DecideRestart(T.AddMinutes(55), 3, 30);
        // The first is an hour old: a fourth crash in the rolling hour is only the third restart.
        Assert.Equal(new CrashRestart(true, 3, 3, 30), runtime.DecideRestart(T.AddMinutes(60), 3, 30));
    }

    [Fact]
    public void With_no_restarts_allowed_a_crash_keeps_it_down_at_once() =>
        Assert.Equal(new CrashRestart(false, 0, 0, 0), new DockRuntime().DecideRestart(T, 0, 30));

    [Fact]
    public async Task Concurrent_crash_decisions_never_exceed_the_cap()
    {
        var runtime = new DockRuntime();
        var decisions = await Task.WhenAll(Enumerable.Range(0, 40).Select(i => Task.Run(() => runtime.DecideRestart(T.AddSeconds(i), 3, 30))));
        Assert.Equal(3, decisions.Count(d => d.Scheduled));
    }

    [Fact]
    public async Task Edge_shows_the_kept_down_page_when_Dock_refuses_the_wake()
    {
        var backend = new FakeBackend { WakeAnswer = WakeStart.KeptDown };
        var app = new AppRuntime(Routes.App(), TimeProvider.System);
        Assert.Equal(WakeOutcome.KeptDown, await app.EnsureAwakeAsync(backend, TimeSpan.FromSeconds(5), CancellationToken.None));
        Assert.False(app.Awake);
    }

    [Fact]
    public void The_owner_is_told_what_Dock_does_about_each_crash()
    {
        var id = Guid.NewGuid();
        var (title, body, key) = Endgame.ControlPlane.Endpoints.InternalEndpoints.CrashNotice("Dive Seat Sheet", new CrashRestart(true, 2, 3, 30), id, T);
        Assert.Equal("Dive Seat Sheet stopped working", title);
        Assert.Equal("It crashed, and Endgame starts it again by itself in about 30 seconds (up to 3 times an hour; this is restart 2 of 3). Visitors see an unavailable page until then. If it keeps crashing, restore its last good version from its history.", body);
        Assert.StartsWith("crash:", key, StringComparison.Ordinal);

        (title, body, key) = Endgame.ControlPlane.Endpoints.InternalEndpoints.CrashNotice("Dive Seat Sheet", new CrashRestart(false, 3, 3, 0), id, T);
        Assert.Equal("Dive Seat Sheet keeps crashing and stays down", title);
        Assert.Equal("It crashed again after Endgame had started it 3 times in the last hour, so Endgame has stopped starting it. It stays down, and visitors see an unavailable page, until you rebuild it or restore its last good version from its history.", body);
        Assert.StartsWith("crash-loop:", key, StringComparison.Ordinal);

        // An older Dock says nothing of a restart: the notice says what is true without one.
        Assert.Equal("It crashed and visitors see an unavailable page. Its last good version can be restored from its history.",
            Endgame.ControlPlane.Endpoints.InternalEndpoints.CrashNotice("Dive Seat Sheet", null, id, T).Body);
    }
}
