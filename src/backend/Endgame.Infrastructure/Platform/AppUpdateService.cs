using System.Text.Json;
using Endgame.Application.Common;
using Endgame.Domain.Platform;
using Endgame.Infrastructure.Persistence;
using Endgame.Infrastructure.Persistence.Records;
using Endgame.Infrastructure.Tenancy;
using Endgame.Infrastructure.Tree;
using Endgame.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Endgame.Infrastructure.Platform;

/// <summary>One shared service an app uses that has moved on since the app was built.</summary>
/// <param name="Service">The graph's key (<c>identity</c>, <c>email</c>, …); the console names it.</param>
/// <param name="BuiltWith">The version the running app was built against.</param>
/// <param name="Current">The service's version now.</param>
/// <param name="Changes">What changed in each release since, oldest first, one plain sentence each.</param>
public sealed record ServiceUpdateView(string Service, string BuiltWith, string Current, IReadOnlyList<string> Changes);

/// <summary>
/// "Update available" on an app (founder decision, v17): the shared services it uses whose version moved on after its running
/// version was built. Never applied by itself — its owner rebuilds it (<c>POST /api/apps/{id}/rebuild</c>).
/// </summary>
public sealed record AppUpdateView(IReadOnlyList<ServiceUpdateView> Services);

/// <summary>
/// The versions an app is built against, and what has moved on since. Each published version records the shared services'
/// versions the first time it runs (<see cref="RecordAsync"/>); a version published before that was recorded is held to each
/// service's first version. Only the services the app actually uses count (the organisation graph's <c>depends-on</c> edges,
/// the same list "What it uses" shows), so an e-mail change never marks an app that sends no mail.
/// </summary>
public sealed class AppUpdateService(EndgameDbContext db, TenantSession session, OntologyService ontology, SharedServiceCatalog catalog, TimeProvider clock)
{
    /// <summary>The plain names the console uses for the services ("How data flows"), for the rebuild's own request.</summary>
    private static readonly IReadOnlyDictionary<string, string> Names = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["identity"] = "Sign-in",
        ["data"] = "Stored data",
        ["models"] = "AI inside apps",
        ["email"] = "Email",
        ["webhooks"] = "Incoming data",
        ["schedules"] = "Scheduled jobs",
        ["telemetry"] = "Health and traffic",
    };

    public static string NameOf(string service) => Names.TryGetValue(service, out var name) ? name : service;

    /// <summary>Dock reports <paramref name="version"/> running: what it was built with is recorded once, at today's versions.</summary>
    public async Task RecordAsync(Guid organisationId, Guid appId, string version, CancellationToken cancellationToken)
    {
        var trimmed = version.Trim();
        session.UseOrganisation(organisationId);
        var known = await db.AppBuilds.AsNoTracking().AnyAsync(b => b.OrganisationId == organisationId && b.AppId == appId && b.Version == trimmed, cancellationToken);
        if (known)
        {
            return;
        }

        db.AppBuilds.Add(new AppBuildRecord
        {
            OrganisationId = organisationId,
            Id = Guid.NewGuid(),
            AppId = appId,
            Version = trimmed,
            ServicesJson = JsonSerializer.Serialize(catalog.Current()),
            BuiltAt = clock.GetUtcNow(),
        });
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();
    }

    /// <summary>What has moved on for the app's running version; null when nothing has, or nothing is published.</summary>
    public async Task<AppUpdateView?> ForAsync(ResolvedScope app, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(app);
        session.UseOrganisation(app.OrganisationId);
        var version = await db.Apps.AsNoTracking().Where(a => a.OrganisationId == app.OrganisationId && a.Id == app.AppId).Select(a => a.CurrentVersion).SingleOrDefaultAsync(cancellationToken);
        if (version is null)
        {
            return null;
        }

        var built = await BuiltWithAsync(app.OrganisationId, app.AppId!.Value, version, cancellationToken);
        var graph = await ontology.BuildAsync(app, "data-flow", cancellationToken);
        var uses = graph.Edges.Where(e => e.Type == OntologyService.DependsOn && e.From == $"app:{app.AppId}" && e.To.StartsWith("service:", StringComparison.Ordinal))
            .Select(e => e.To["service:".Length..]).Distinct(StringComparer.Ordinal);
        var current = catalog.Current();
        var moved = uses
            .Where(s => current.ContainsKey(s) && built.ContainsKey(s))
            .Select(s => (Service: s, Since: catalog.Since(s, built[s])))
            .Where(x => x.Since.Count > 0)
            .OrderBy(x => SharedServiceCatalog.Services.ToList().IndexOf(x.Service))
            .Select(x => new ServiceUpdateView(x.Service, built[x.Service], current[x.Service], x.Since.Select(r => r.Changed).ToList()))
            .ToList();
        return moved.Count == 0 ? null : new AppUpdateView(moved);
    }

    /// <summary>
    /// The change the rebuild asks the factory for: the app built again on the services' new versions, everything it does checked
    /// again, and nothing else changed. The factory's normal change pipeline does the rest (screen, plan, build, check, publish).
    /// </summary>
    public static string RebuildRequest(AppUpdateView update)
    {
        ArgumentNullException.ThrowIfNull(update);
        var lines = update.Services.Select(s => $"- {NameOf(s.Service)} {s.BuiltWith} → {s.Current}: {string.Join(" ", s.Changes)}");
        return $"Rebuild on the newest {Join(update.Services.Select(s => NameOf(s.Service)).ToList())}.\n"
            + "Build it again against these shared services' new versions, keep everything it does working exactly as it does now, and change nothing else:\n"
            + string.Join("\n", lines);
    }

    /// <summary>"Sign-in", "Sign-in and Email", "Sign-in, Email and Stored data".</summary>
    public static string Join(IReadOnlyList<string> names)
    {
        ArgumentNullException.ThrowIfNull(names);
        return names.Count switch
        {
            0 => "",
            1 => names[0],
            _ => $"{string.Join(", ", names.Take(names.Count - 1))} and {names[^1]}",
        };
    }

    /// <summary>Refused plainly when there is nothing to rebuild for: the app is on every service's newest version.</summary>
    public static EndgameProblem NoUpdate() =>
        new(409, "no_update", "There is no update to rebuild for", "Every shared service this app uses is on the version it was built with, so there is nothing to rebuild it for.");

    private async Task<IReadOnlyDictionary<string, string>> BuiltWithAsync(Guid organisationId, Guid appId, string version, CancellationToken cancellationToken)
    {
        var json = await db.AppBuilds.AsNoTracking().Where(b => b.OrganisationId == organisationId && b.AppId == appId && b.Version == version)
            .Select(b => b.ServicesJson).SingleOrDefaultAsync(cancellationToken);
        var recorded = json is null ? null : JsonSerializer.Deserialize<Dictionary<string, string>>(json);
        // A version that ran before versions were recorded is held to each service's first; a service the record does not name
        // (one added since) likewise.
        var first = catalog.First();
        return first.Keys.ToDictionary(k => k, k => recorded is not null && recorded.TryGetValue(k, out var v) ? v : first[k], StringComparer.Ordinal);
    }
}
