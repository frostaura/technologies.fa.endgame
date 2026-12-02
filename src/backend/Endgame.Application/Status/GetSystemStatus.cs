namespace Endgame.Application.Status;

/// <summary>
/// Use case: the live health of every service. Probes run concurrently, so the report takes as long
/// as the slowest service rather than the sum of them. The whole is healthy only if every part is.
/// </summary>
/// <remarks>
/// Real-stack review 8, #39: the status page said "This console — Not answering" and "Your organisation, people and credits —
/// Not answering" on a page those two had just served, and flapped from 6 of 7 to 3 of 7 between two loads under load. So a
/// service that answered the very request asking — the control plane always, the console when the request came from its
/// page — is never reported down by it; and a probe that fails is asked once more before its service is reported down: red
/// takes two failures in a row.
/// </remarks>
public sealed class GetSystemStatus(IEnumerable<IServiceHealthProbe> probes, TimeProvider clock)
{
    /// <summary>How long to wait before asking a service that did not answer a second time.</summary>
    public static readonly TimeSpan SecondTry = TimeSpan.FromMilliseconds(250);

    /// <summary>The detail of a service that answered the request asking, whatever its own check said.</summary>
    public const string AnsweredThis = "It answered this request.";

    /// <param name="answering">The services that answered the request asking (by key): never reported down from it.</param>
    public async Task<SystemStatus> HandleAsync(CancellationToken cancellationToken, IReadOnlySet<string>? answering = null)
    {
        var ordered = probes.OrderBy(p => p.Order).ThenBy(p => p.Key, StringComparer.Ordinal).ToList();
        var results = await Task.WhenAll(ordered.Select(p => ProbeAsync(p, answering?.Contains(p.Key) == true, cancellationToken)));
        var overall = results.Length > 0 && results.All(r => r.State == HealthState.Healthy)
            ? HealthState.Healthy
            : HealthState.Unhealthy;
        return new SystemStatus(overall, clock.GetUtcNow(), results);
    }

    private async Task<ServiceHealth> ProbeAsync(IServiceHealthProbe probe, bool answered, CancellationToken cancellationToken)
    {
        if (answered && probe.Key == ControlPlaneKey)
        {
            // The control plane is answering this very request: asking itself over the network only adds load to prove it.
            return new ServiceHealth(probe.Key, probe.Name, HealthState.Healthy, 0, AnsweredThis);
        }

        var first = await ProbeSafelyAsync(probe, cancellationToken);
        if (first.State == HealthState.Healthy)
        {
            return first;
        }

        // One failure is not yet an outage: asked again, a service busy for a moment answers.
        await Task.Delay(SecondTry, clock, cancellationToken);
        var second = await ProbeSafelyAsync(probe, cancellationToken);
        if (second.State == HealthState.Healthy || !answered)
        {
            return second;
        }

        return second with { State = HealthState.Healthy, Detail = $"{AnsweredThis} Its own health check did not answer: {second.Detail}" };
    }

    /// <summary>The control plane's key: the service that serves the status itself.</summary>
    public const string ControlPlaneKey = "control-plane";

    /// <summary>A probe that breaks its contract and throws still yields a row, marked unhealthy.</summary>
    private static async Task<ServiceHealth> ProbeSafelyAsync(IServiceHealthProbe probe, CancellationToken cancellationToken)
    {
        try
        {
            return await probe.ProbeAsync(cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
        {
            return new ServiceHealth(probe.Key, probe.Name, HealthState.Unhealthy, 0, ex.Message);
        }
    }
}
