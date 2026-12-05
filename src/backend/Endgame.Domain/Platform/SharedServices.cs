namespace Endgame.Domain.Platform;

/// <summary>
/// One release of a shared platform service an app is built against: its key (<c>identity</c>, <c>data</c>, <c>models</c>,
/// <c>email</c>, <c>webhooks</c>, <c>schedules</c>, <c>telemetry</c> — the organisation graph's <c>service:&lt;key&gt;</c>), its version,
/// and what changed for the apps that use it, in one plain sentence the owner reads.
/// </summary>
public sealed record SharedServiceRelease(string Service, string Version, string Changed);

/// <summary>
/// The shared services' versions (founder decision, v17): every app is built against the versions current when it is published,
/// and when a service it uses moves on, the app is marked "Update available" with what changed. It is never rebuilt
/// automatically — its owner rebuilds it, one confirmed action that shows its estimate first. A new release of a service is a new
/// line here, in the same change as the service itself, oldest first.
/// </summary>
public class SharedServiceCatalog
{
    /// <summary>The services every app kit links, by the graph's key.</summary>
    public static readonly IReadOnlyList<string> Services = ["identity", "data", "models", "email", "webhooks", "schedules", "telemetry"];

    /// <summary>Every release, oldest first. Each service's first is the version an app published before versions were recorded is held to.</summary>
    public virtual IReadOnlyList<SharedServiceRelease> Releases { get; } =
    [
        new("identity", "1.0", "Sign-in with passkeys, invitations and the organisation subdomain hand-off."),
        new("data", "1.0", "A database of its own on the shared server."),
        new("models", "1.0", "Model calls within the app's AI allowance."),
        new("email", "1.0", "E-mail sent from the organisation's address."),
        new("webhooks", "1.0", "Signed incoming calls from outside devices."),
        new("schedules", "1.0", "Recurring jobs on a schedule, in a time zone."),
        new("telemetry", "1.0", "Visits, response times and custom events, kept for the organisation."),
    ];

    /// <summary>Each service's version now: its newest release.</summary>
    public IReadOnlyDictionary<string, string> Current() =>
        Releases.GroupBy(r => r.Service, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Last().Version, StringComparer.Ordinal);

    /// <summary>Each service's first version: what an app published before versions were recorded is taken to be built against.</summary>
    public IReadOnlyDictionary<string, string> First() =>
        Releases.GroupBy(r => r.Service, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.First().Version, StringComparer.Ordinal);

    /// <summary>
    /// What changed in <paramref name="service"/> after <paramref name="builtWith"/>, oldest first: every release listed after it.
    /// Empty when it is the newest, or when the version is not one this catalog knows (nothing is guessed).
    /// </summary>
    public IReadOnlyList<SharedServiceRelease> Since(string service, string builtWith)
    {
        var mine = Releases.Where(r => string.Equals(r.Service, service, StringComparison.Ordinal)).ToList();
        var at = mine.FindIndex(r => string.Equals(r.Version, builtWith, StringComparison.Ordinal));
        return at < 0 ? [] : mine.Skip(at + 1).ToList();
    }
}
