using System.Diagnostics;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Endgame.Hosting.Contracts;

using Endgame.Tests.Fixtures;

namespace Endgame.Tests.Hosting;

/// <summary>
/// A whole hosting stack on the real Docker Engine, named <c>test-endgame-&lt;run id&gt;-*</c>: PostgreSQL, the
/// egress proxy, Dock (with the socket) and Edge, built from this repository's own Dockerfiles,
/// with the control plane faked in the test process. Two apps are created from the fixture
/// template, built and started once for the whole collection. Everything is removed afterwards.
/// </summary>
public sealed class HostingEnvironment : IAsyncLifetime
{
    public const string Organisation = "acme";
    public const string Division = "apps";
    /// <summary>This run's own pool (<see cref="DockerCli.SubnetPoolAsync"/>), set before anything starts.</summary>
    public static string SubnetPool { get; private set; } = "";
    public const string NotesHost = "acme.endgame.test";

    /// <summary>The fake control plane as apps reach it, through the proxy.</summary>
    public const string PlatformHost = "endgame-platform.test";

    public static readonly Guid OrganisationId = Guid.Parse("a0000000-0000-0000-0000-00000000000a");

    private static readonly TimeSpan Long = TimeSpan.FromMinutes(20);
    private readonly string postgresPassword = Convert.ToHexString(RandomNumberGenerator.GetBytes(12));

    public string Token { get; } = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));

    public string RepositoryRoot { get; } = FindRepositoryRoot();

    private string Dockerfile => Path.Combine(RepositoryRoot, "src", "backend", "Dockerfile");

    public FakeControlPlane ControlPlane { get; private set; } = null!;

    public Uri DockUrl { get; private set; } = null!;

    public Uri EdgeUrl { get; private set; } = null!;

    public Uri EdgeControlUrl { get; private set; } = null!;

    /// <summary>The notes app: public, served at both address shapes, allowed out to example.com.</summary>
    public Guid NotesApp { get; } = Guid.NewGuid();

    /// <summary>The ledger app: public, no outbound allow-list, its own database.</summary>
    public Guid LedgerApp { get; } = Guid.NewGuid();

    /// <summary>Dock's pause before starting a crashed app again, in this environment.</summary>
    public const int AutoRestartDelaySeconds = 4;

    public string NotesBuild { get; private set; } = "";

    public TimeSpan BuildTime { get; private set; }

    public TimeSpan WorkspaceImageTime { get; private set; }

    public List<string> Timings { get; } = [];

    public static string Container(string name) => DockerCli.Prefix + name;

    public static string AppContainer(Guid appId) => $"{DockerCli.Prefix}app-{appId:N}";

    public async Task InitializeAsync()
    {
        if (DockerCli.WhyUnavailable is not null)
        {
            return;
        }

        await DockerCli.RemoveEverythingOursAsync();
        // A run whose test host died left its whole stack — and what its Dock made — behind: removed first (R3-3).
        await DockerCli.RemoveStaleRunsAsync();
        SubnetPool = await DockerCli.SubnetPoolAsync();
        ControlPlane = await FakeControlPlane.StartAsync(Token, listenOnAllInterfaces: OperatingSystem.IsLinux());

        var clock = Stopwatch.StartNew();
        await Task.WhenAll(
            DockerCli.CheckedAsync(Long, "build", "-q", "-f", Dockerfile, "--build-arg", "PROJECT=Endgame.Dock", "-t", Container("dock:it"), RepositoryRoot),
            DockerCli.CheckedAsync(Long, "build", "-q", "-f", Dockerfile, "--build-arg", "PROJECT=Endgame.Edge", "-t", Container("edge:it"), RepositoryRoot),
            DockerCli.CheckedAsync(Long, "build", "-q", "-t", Container("egress:it"), Path.Combine(RepositoryRoot, "src", "egress")));
        Timings.Add($"service images built in {clock.Elapsed.TotalSeconds:F0}s");

        var dockPort = FreePort();
        var edgePort = FreePort();
        var edgeControlPort = FreePort();
        DockUrl = new Uri($"http://127.0.0.1:{dockPort}");
        EdgeUrl = new Uri($"http://127.0.0.1:{edgePort}");
        EdgeControlUrl = new Uri($"http://127.0.0.1:{edgeControlPort}");
        var platform = $"http://host.docker.internal:{ControlPlane.Port}";
        string[] hostGateway = ["--add-host", "host.docker.internal:host-gateway"];

        await DockerCli.CheckedAsync("network", "create", "--label", "endgame.test=1", Container("ctl"));
        await DockerCli.CheckedAsync(["run", "-d", "--name", Container("postgres"), .. TestContainers.Labels(), "--tmpfs", "/var/lib/postgresql/data:rw", "--network", Container("ctl"),
            "-e", $"POSTGRES_PASSWORD={postgresPassword}", "postgres:16.16-alpine"]);
        // The proxy reaches the fake control plane by a name with only an IPv4 address: Docker
        // Desktop also gives host.docker.internal an IPv6 one, which the proxy tries first and cannot reach.
        await DockerCli.CheckedAsync(["run", "-d", "--name", Container("egress"), .. TestContainers.Labels(), "--network", Container("ctl"), "--add-host", $"{PlatformHost}:host-gateway",
            "--sysctl", "net.ipv6.conf.all.disable_ipv6=1", Container("egress:it")]);
        await WaitAsync("PostgreSQL", async () => (await DockerCli.RunAsync(TimeSpan.FromSeconds(10), "exec", Container("postgres"), "pg_isready", "-U", "postgres")).ExitCode == 0, TimeSpan.FromMinutes(1));

        var template = Path.Combine(RepositoryRoot, "src", "backend", "Endgame.Tests", "Hosting", "Fixtures", "app-template");
        await DockerCli.CheckedAsync(
        [
            "run", "-d", "--name", Container("dock"), .. TestContainers.Labels(), "--network", Container("ctl"), .. hostGateway,
            "--group-add", SocketGroup(),
            "-v", "/var/run/docker.sock:/var/run/docker.sock",
            "-v", $"{Container("dock-data")}:/data",
            "-v", $"{template}:/opt/endgame/app-template:ro",
            "-p", $"127.0.0.1:{dockPort}:8080",
            "-e", $"{HostingConventions.ServiceTokenVariable}={Token}",
            "-e", $"Dock__ResourcePrefix={DockerCli.Prefix}",
            // A crashed app is started again by Dock after this pause (v17): short, so a test sees it without a visit.
            "-e", $"Dock__AutoRestartDelaySeconds={AutoRestartDelaySeconds}",
            "-e", $"Dock__Instance={DockerCli.Prefix.TrimEnd('-')}",
            "-e", $"Dock__SubnetPool={SubnetPool}",
            "-e", $"Dock__WorkspaceImageRepository={DockerCli.SharedPrefix}workspace",
            "-e", $"Dock__SecretKey={Convert.ToHexString(RandomNumberGenerator.GetBytes(24))}",
            "-e", $"Dock__PostgresAdmin=Host={Container("postgres")};Username=postgres;Password={postgresPassword};Database=postgres",
            "-e", $"Dock__Peers__Edge={Container("edge")}",
            "-e", $"Dock__Peers__Postgres={Container("postgres")}",
            "-e", $"Dock__Peers__Egress={Container("egress")}",
            "-e", $"Dock__ControlPlaneUrl={platform}",
            "-e", $"Dock__EdgeControlUrl=http://{Container("edge")}:8081",
            "-e", $"Dock__PlatformUrlForApps=http://{PlatformHost}:{ControlPlane.Port}",
            "-e", $"Dock__PlatformHost={PlatformHost}",
            "-e", $"Dock__PlatformPort={ControlPlane.Port}",
            "-e", "Dock__LeaseSweepSeconds=2",
            "-e", "Dock__MemorySampleSeconds=2",
            "-e", "Dock__TelemetryExport=false",
            Container("dock:it"),
        ]);
        await DockerCli.CheckedAsync(
        [
            "run", "-d", "--name", Container("edge"), .. TestContainers.Labels(), "--network", $"name={Container("ctl")},gw-priority=100", .. hostGateway,
            "-p", $"127.0.0.1:{edgePort}:8080",
            "-p", $"127.0.0.1:{edgeControlPort}:8081",
            "-e", $"{HostingConventions.ServiceTokenVariable}={Token}",
            "-e", $"Edge__ControlPlaneUrl={platform}",
            "-e", $"Edge__DockUrl=http://{Container("dock")}:8080",
            "-e", $"Edge__AppSubnetPools__0={SubnetPool}",
            "-e", "Edge__RoutesPollSeconds=1",
            "-e", "Edge__IdleSweepMilliseconds=250",
            "-e", "Edge__CrashBackoffSeconds=4",
            "-e", "Edge__AccessCacheSeconds=0",
            "-e", "Edge__SecondsPerIdleMinute=1",
            "-e", $"Edge__PlatformOrigin=http://localhost:{edgePort}",
            "-e", $"ReverseProxy__Clusters__console__Destinations__primary__Address={platform}/",
            Container("edge:it"),
        ]);

        await WaitAsync("Edge", async () => (await Http().GetAsync(new Uri(EdgeUrl, "/health"))).IsSuccessStatusCode, TimeSpan.FromMinutes(1));
        clock.Restart();
        await WaitAsync("Dock's workspace image", async () =>
        {
            using var response = await Http().GetAsync(new Uri(DockUrl, "/health"));
            var body = await response.Content.ReadAsStringAsync();
            if (body.Contains("\"workspaceImage\":\"failed", StringComparison.Ordinal))
            {
                throw new InvalidOperationException("Dock could not build the workspace image: " + body + "\n" + await LogsAsync("dock"));
            }

            return body.Contains("\"workspaceImage\":\"ready\"", StringComparison.Ordinal);
        }, Long);
        WorkspaceImageTime = clock.Elapsed;
        Timings.Add($"workspace image ready in {WorkspaceImageTime.TotalSeconds:F0}s");

        foreach (var (app, allowed) in new[] { (NotesApp, new[] { "example.com" }), (LedgerApp, Array.Empty<string>()) })
        {
            await DockAsync(HttpMethod.Post, "/internal/repos", new CreateRepositoryRequest(app));
            clock.Restart();
            var build = await DockAsync<BuildResult>(HttpMethod.Post, $"/internal/apps/{app:D}/build", new BuildRequest(null));
            if (app == NotesApp)
            {
                BuildTime = clock.Elapsed;
                NotesBuild = build.Image;
                Timings.Add($"first app build in {BuildTime.TotalSeconds:F1}s");
            }

            // No token in the request: Dock asks the control plane for it.
            await DockAsync<AppStatus>(HttpMethod.Post, $"/internal/apps/{app:D}/start", new StartAppRequest(OrganisationId, null, null, null, allowed));
        }

        PublishRoutes();
        await RefreshEdgeAsync();
    }

    public async Task DisposeAsync()
    {
        if (DockerCli.WhyUnavailable is not null)
        {
            return;
        }

        await ControlPlane.DisposeAsync();
        if (Environment.GetEnvironmentVariable("ENDGAME_TEST_KEEP_DOCKER") == "1")
        {
            return; // debugging only: leaves every resource of this run for inspection
        }

        await DockerCli.RemoveEverythingOursAsync();
    }

    /// <summary>Publishes the routing table, with per-app overrides of the defaults.</summary>
    /// <param name="ledgerIdleSeconds">The ledger app's idle setting; the edge under test counts an idle minute as a second.</param>
    /// <param name="extra">More routes, e.g. the real template's app.</param>
    public void PublishRoutes(int ledgerIdleSeconds = 3600, params RouteView[] extra)
    {
        ControlPlane.SetRoutes(
        [
            Route(NotesApp, "notes", 3600),
            Route(LedgerApp, "ledger", ledgerIdleSeconds),
            .. extra,
        ]);
    }

    public RouteView Route(Guid app, string project, int idleSeconds, string access = AppAccess.Public)
    {
        var scope = $"{Organisation}/{Division}/{project}/web";
        return new RouteView(app, OrganisationId, scope, $"/{scope}/", NotesHost, $"/{Division}/{project}/web/", $"http://{AppContainer(app)}:8080",
            "running", false, new SleepSetting(SleepSetting.Auto, idleSeconds, "default", "default"), "v1", access, false, null, []);
    }

    public async Task RefreshEdgeAsync()
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(EdgeControlUrl, "/internal/routes/refresh"));
        request.Headers.Authorization = new AuthenticationHeaderValue(HostingConventions.ServiceTokenScheme, Token);
        using var response = await Http().SendAsync(request);
        response.EnsureSuccessStatusCode();
    }

    public async Task EdgeControlAsync(HttpMethod method, string path, object? body = null)
    {
        using var request = new HttpRequestMessage(method, new Uri(EdgeControlUrl, path));
        request.Headers.Authorization = new AuthenticationHeaderValue(HostingConventions.ServiceTokenScheme, Token);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        using var response = await Http().SendAsync(request);
        response.EnsureSuccessStatusCode();
    }

    public async Task<JsonElement> EdgeAppsAsync()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(EdgeControlUrl, "/internal/apps"));
        request.Headers.Authorization = new AuthenticationHeaderValue(HostingConventions.ServiceTokenScheme, Token);
        using var response = await Http().SendAsync(request);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    public async Task<HttpResponseMessage> DockAsync(HttpMethod method, string path, object? body = null)
    {
        using var request = new HttpRequestMessage(method, new Uri(DockUrl, path));
        request.Headers.Authorization = new AuthenticationHeaderValue(HostingConventions.ServiceTokenScheme, Token);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        var response = await Http(TimeSpan.FromMinutes(15)).SendAsync(request);
        if (!response.IsSuccessStatusCode && (int)response.StatusCode >= 500)
        {
            var text = await response.Content.ReadAsStringAsync();
            throw new HttpRequestException($"{method} {path} answered {(int)response.StatusCode}: {text}\n--- dock log ---\n{await LogsAsync("dock")}");
        }

        return response;
    }

    public async Task<T> DockAsync<T>(HttpMethod method, string path, object? body = null)
    {
        using var response = await DockAsync(method, path, body);
        if (!response.IsSuccessStatusCode)
        {
            throw new HttpRequestException($"{method} {path} answered {(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        }

        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    /// <summary>A client of the edge's public listener, sending <paramref name="host"/> as the Host header.</summary>
    public HttpClient EdgeClient(string? host = null)
    {
        var client = new HttpClient(new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false, PooledConnectionLifetime = TimeSpan.Zero })
        {
            BaseAddress = EdgeUrl,
            Timeout = TimeSpan.FromSeconds(60),
        };
        if (host is not null)
        {
            client.DefaultRequestHeaders.Host = host;
        }

        return client;
    }

    public async Task<string> LogsAsync(string name)
    {
        var (_, stdout, stderr) = await DockerCli.RunAsync(TimeSpan.FromSeconds(20), "logs", "--tail", "400", Container(name));
        return stdout + stderr;
    }

    public static async Task WaitAsync(string what, Func<Task<bool>> condition, TimeSpan timeout)
    {
        var clock = Stopwatch.StartNew();
        Exception? last = null;
        while (clock.Elapsed < timeout)
        {
            try
            {
                if (await condition())
                {
                    return;
                }
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException)
            {
                last = e;
            }

            await Task.Delay(200);
        }

        throw new TimeoutException($"{what} was not ready after {timeout}. {last?.Message}");
    }

    private static HttpClient Http(TimeSpan? timeout = null) => new() { Timeout = timeout ?? TimeSpan.FromSeconds(10) };

    // Docker Desktop's socket is root:root inside its VM, so the group is 0; on Linux, the socket's own.
    private static string SocketGroup()
    {
        if (!OperatingSystem.IsLinux() || !File.Exists("/var/run/docker.sock"))
        {
            return "0";
        }

        var stat = Process.Start(new ProcessStartInfo("stat", ["-c", "%g", "/var/run/docker.sock"]) { RedirectStandardOutput = true })!;
        stat.WaitForExit();
        return stat.StandardOutput.ReadToEnd().Trim();
    }

    private static int FreePort() => TestPorts.Free();

    private static string FindRepositoryRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "src", "backend", "Endgame.slnx")))
            {
                return dir.FullName;
            }
        }

        throw new InvalidOperationException("The repository root was not found above the test output directory.");
    }
}

[CollectionDefinition(Name)]
public sealed class HostingCollection : ICollectionFixture<HostingEnvironment>
{
    public const string Name = "Real Docker hosting";
}
