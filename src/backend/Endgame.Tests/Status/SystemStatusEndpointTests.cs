using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Endgame.Infrastructure.Health;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Endgame.Tests.Status;

/// <summary>
/// The real control plane, in process. Only the network is replaced: health calls go to a fake
/// handler that answers per host, and the database points at a port nothing listens on — so the
/// database row is a genuine failed connection, not a stub. With no database there is no session to
/// sign in with, so a signed-in request is stood in for by a header the test scheme reads.
/// </summary>
public sealed class SystemStatusEndpointTests
{
    private const string UnreachableDatabase = "Host=127.0.0.1;Port=1;Database=endgame;Username=endgame;Password=unused;Timeout=1";

    private static WebApplicationFactory<Program> Factory(Func<HttpRequestMessage, HttpResponseMessage> answer) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ConnectionStrings:Endgame", UnreachableDatabase);
            builder.UseSetting("Database:AutoMigrateOnStartup", "false");
            builder.UseSetting("Sweeps:Enabled", "false");
            builder.UseEnvironment("Testing");
            builder.ConfigureServices(services =>
            {
                services.AddHttpClient(HttpHealthProbe.ClientName)
                    .ConfigurePrimaryHttpMessageHandler(() => new FakeHandler(answer));
                services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, SignedInByHeader>(SignedInByHeader.Name, null);
                services.PostConfigure<AuthenticationOptions>(options => options.DefaultAuthenticateScheme = SignedInByHeader.Name);
            });
        });

    private static HttpResponseMessage Healthy(HttpRequestMessage _) =>
        new(HttpStatusCode.OK) { Content = JsonContent.Create(new { status = "healthy" }) };

    private static async Task<JsonElement> GetStatus(WebApplicationFactory<Program> factory, bool signedIn = true)
    {
        using var client = factory.CreateClient();
        if (signedIn)
        {
            client.DefaultRequestHeaders.Add(SignedInByHeader.Header, "yes");
        }

        var response = await client.GetAsync("/api/system/status");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static JsonElement Service(JsonElement status, string key) =>
        status.GetProperty("services").EnumerateArray().Single(s => s.GetProperty("key").GetString() == key);

    [Fact]
    public async Task Reports_every_service_in_a_stable_order()
    {
        await using var factory = Factory(Healthy);
        var status = await GetStatus(factory);

        var keys = status.GetProperty("services").EnumerateArray().Select(s => s.GetProperty("key").GetString()).ToList();
        Assert.Equal(["control-plane", "edge", "runner", "dock", "database", "console", "ops"], keys);
        Assert.True(status.TryGetProperty("checkedAt", out _));
    }

    [Fact]
    public async Task Signed_out_it_says_only_whether_the_whole_is_healthy_and_when()
    {
        await using var factory = Factory(Healthy);
        var status = await GetStatus(factory, signedIn: false);

        Assert.Equal(["overall", "checkedAt"], status.EnumerateObject().Select(p => p.Name).ToList());
        Assert.Equal("unhealthy", status.GetProperty("overall").GetString());
    }

    [Fact]
    public async Task Services_that_answer_2xx_are_healthy_and_an_unreachable_database_is_not()
    {
        await using var factory = Factory(Healthy);
        var status = await GetStatus(factory);

        Assert.Equal("healthy", Service(status, "edge").GetProperty("state").GetString());
        Assert.Equal("healthy", Service(status, "runner").GetProperty("state").GetString());
        var database = Service(status, "database");
        Assert.Equal("unhealthy", database.GetProperty("state").GetString());
        Assert.Equal("unhealthy", status.GetProperty("overall").GetString());
    }

    [Fact]
    public async Task A_service_answering_503_is_unhealthy_and_its_own_detail_is_passed_through()
    {
        await using var factory = Factory(request => request.RequestUri!.Host == "dock"
            ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
            {
                Content = JsonContent.Create(new { status = "unhealthy", detail = "Engine unreachable: refused" }),
            }
            : Healthy(request));
        var status = await GetStatus(factory);

        var dock = Service(status, "dock");
        Assert.Equal("unhealthy", dock.GetProperty("state").GetString());
        Assert.Equal("Engine unreachable: refused", dock.GetProperty("detail").GetString());
        Assert.Equal("healthy", Service(status, "edge").GetProperty("state").GetString());
    }

    [Fact]
    public async Task A_service_that_cannot_be_reached_is_unhealthy_with_the_reason()
    {
        await using var factory = Factory(request => request.RequestUri!.Host == "runner"
            ? throw new HttpRequestException("Connection refused")
            : Healthy(request));
        var status = await GetStatus(factory);

        var runner = Service(status, "runner");
        Assert.Equal("unhealthy", runner.GetProperty("state").GetString());
        Assert.Contains("Connection refused", runner.GetProperty("detail").GetString());
    }

    /// <summary>Real-stack review 8, #39: "This console — Not answering" and the control plane "Not answering", on a page they served.</summary>
    [Fact]
    public async Task What_answered_the_request_is_never_reported_down_from_it()
    {
        await using var factory = Factory(request => request.RequestUri!.Host is "console" or "control-plane"
            ? throw new HttpRequestException("No answer within 2000 ms")
            : Healthy(request));
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(SignedInByHeader.Header, "yes");
        client.DefaultRequestHeaders.Referrer = new Uri($"{client.BaseAddress!.GetLeftPart(UriPartial.Authority)}/system");
        var status = await client.GetFromJsonAsync<JsonElement>("/api/system/status");

        var controlPlane = Service(status, "control-plane");
        Assert.Equal("healthy", controlPlane.GetProperty("state").GetString());
        Assert.Equal("It answered this request.", controlPlane.GetProperty("detail").GetString());
        var console = Service(status, "console");
        Assert.Equal("healthy", console.GetProperty("state").GetString());
        Assert.StartsWith("It answered this request.", console.GetProperty("detail").GetString(), StringComparison.Ordinal);

        // Asked from anywhere but a console page, the console's own check decides.
        Assert.Equal("unhealthy", Service(await GetStatus(factory), "console").GetProperty("state").GetString());
        Assert.Equal("healthy", Service(await GetStatus(factory), "control-plane").GetProperty("state").GetString());
    }

    /// <summary>#39: probes flapped from 6 of 7 to 3 of 7 between two loads; one missed answer is not an outage.</summary>
    [Fact]
    public async Task A_service_that_misses_one_check_and_answers_the_next_is_healthy()
    {
        var asked = new System.Collections.Concurrent.ConcurrentDictionary<string, int>();
        await using var factory = Factory(request => asked.AddOrUpdate(request.RequestUri!.Host, 1, (_, n) => n + 1) == 1 && request.RequestUri!.Host == "runner"
            ? throw new HttpRequestException("No answer within 2000 ms")
            : Healthy(request));
        var status = await GetStatus(factory);

        Assert.Equal("healthy", Service(status, "runner").GetProperty("state").GetString());
        Assert.Equal(2, asked["runner"]);
        Assert.Equal(1, asked["edge"]);
    }

    [Fact]
    public async Task Publishes_an_openapi_document_under_api()
    {
        await using var factory = Factory(Healthy);
        using var client = factory.CreateClient();
        var document = await client.GetFromJsonAsync<JsonElement>("/api/openapi/v1.json");
        Assert.True(document.GetProperty("paths").TryGetProperty("/api/system/status", out _));
    }

    [Fact]
    public async Task Its_own_health_endpoint_answers()
    {
        await using var factory = Factory(Healthy);
        using var client = factory.CreateClient();
        var health = await client.GetFromJsonAsync<JsonElement>("/health");
        Assert.Equal("healthy", health.GetProperty("status").GetString());
    }

    /// <summary>Signs a request in when it carries <see cref="Header"/>; leaves it anonymous otherwise.</summary>
    private sealed class SignedInByHeader(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        public const string Name = "SignedInByHeader";
        public const string Header = "X-Test-Signed-In";

        protected override Task<AuthenticateResult> HandleAuthenticateAsync() => Task.FromResult(Request.Headers.ContainsKey(Header)
            ? AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, Guid.NewGuid().ToString())], Name)), Name))
            : AuthenticateResult.NoResult());
    }

    private sealed class FakeHandler(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(answer(request));
    }
}
