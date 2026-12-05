using System.Collections.Concurrent;
using Endgame.Hosting.Contracts;

namespace Endgame.Dock.Apps;

/// <summary>What Dock knows about an app between Engine calls.</summary>
public sealed class AppRuntime
{
    /// <summary>Start, stop and wake of one app never overlap.</summary>
    public SemaphoreSlim Lifecycle { get; } = new(1, 1);

    /// <summary>When Dock last stopped the app, so the exit that follows is not taken for a crash.</summary>
    public DateTimeOffset? StopRequestedAt { get; set; }

    /// <summary>The most memory the app has been seen using.</summary>
    public long PeakMemoryBytes;

    /// <summary>Memory in use at the last sample, while running.</summary>
    public long LastMemoryBytes;

    private readonly Queue<DateTimeOffset> restarts = new();
    private bool keptDown;

    /// <summary>The automatic restarts used up and the app crashed again: no restart and no wake until someone starts it.</summary>
    public bool KeptDown
    {
        get { lock (restarts) { return keptDown; } }
    }

    /// <summary>
    /// A crash: whether Dock starts the app again by itself. A restart counts when it is decided, whether Dock's own timer or a
    /// visit gets there first, so a crash loop is capped however it is woken. Past the cap the app is kept down.
    /// </summary>
    public CrashRestart DecideRestart(DateTimeOffset now, int perHour, int delaySeconds)
    {
        lock (restarts)
        {
            while (restarts.Count > 0 && now - restarts.Peek() >= TimeSpan.FromHours(1))
            {
                restarts.Dequeue();
            }

            if (keptDown || restarts.Count >= perHour)
            {
                keptDown = true;
                return new CrashRestart(false, restarts.Count, perHour, 0);
            }

            restarts.Enqueue(now);
            return new CrashRestart(true, restarts.Count, perHour, delaySeconds);
        }
    }

    /// <summary>Someone started it (a publish, a restore, a build): the count starts again and it may be woken.</summary>
    public void Started()
    {
        lock (restarts)
        {
            restarts.Clear();
            keptDown = false;
        }
    }
}

public sealed class AppRuntimeRegistry
{
    private readonly ConcurrentDictionary<Guid, AppRuntime> apps = new();

    public AppRuntime For(Guid appId) => apps.GetOrAdd(appId, _ => new AppRuntime());

    public IEnumerable<KeyValuePair<Guid, AppRuntime>> All => apps;
}
