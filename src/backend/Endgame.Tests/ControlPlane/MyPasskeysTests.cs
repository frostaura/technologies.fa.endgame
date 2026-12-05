using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Endgame.Infrastructure.Identity;
using Endgame.Tests.Fixtures;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// Console-desktop #27: the account page said two passkeys existed and never listed them. <c>GET /api/me/passkeys</c> lists each
/// with its name, where it lives, when it was made and when it last signed the person in; it can be renamed and removed, and the
/// last one cannot — it is the only way the person signs in. Real passkeys, from a software authenticator.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class MyPasskeysTests(PostgresServer postgres) : IAsyncLifetime
{
    private ControlPlaneApp app = null!;

    public async Task InitializeAsync() => app = await ControlPlaneApp.StartAsync(postgres, developmentSignIn: false);

    public async Task DisposeAsync() => await app.DisposeAsync();

    private static async Task RegisterAsync(HttpClient client, SoftwareAuthenticator authenticator, object request)
    {
        var options = await ControlPlaneApp.Ok(client.PostAsJsonAsync("/api/auth/passkey/register/options", request));
        await ControlPlaneApp.Ok(client.PostAsJsonAsync("/api/auth/passkey/register/complete", new { credential = authenticator.Create(options["publicKey"]!) }));
    }

    private static async Task LoginAsync(HttpClient client, SoftwareAuthenticator authenticator)
    {
        var options = await ControlPlaneApp.Ok(client.PostAsJsonAsync("/api/auth/passkey/login/options", new { }));
        await ControlPlaneApp.Ok(client.PostAsJsonAsync("/api/auth/passkey/login/complete", new { credential = authenticator.Get(options["publicKey"]!) }));
    }

    private static async Task<JsonArray> ListAsync(HttpClient client) => (await ControlPlaneApp.Ok(client.GetAsync("/api/me/passkeys"))).AsArray();

    [Fact]
    public async Task Each_passkey_is_listed_renamed_and_removed_and_the_last_one_is_kept()
    {
        using var laptop = new SoftwareAuthenticator();
        using var phone = new SoftwareAuthenticator();
        var client = app.Client();
        await RegisterAsync(client, laptop, new { email = "dean@frostaura.net", displayName = "Dean" });

        var one = Assert.Single(await ListAsync(client))!;
        Assert.Equal(laptop.CredentialId, one["id"]!.GetValue<string>());
        Assert.Null(one["name"]);
        Assert.Equal("device", one["kind"]!.GetValue<string>());
        Assert.NotNull(one["createdAt"]);
        // Registering signs the person in with it.
        Assert.NotNull(one["lastUsedAt"]);

        // The last one is refused, with the reason, and kept.
        var refused = await ControlPlaneApp.Expect(await client.DeleteAsync($"/api/me/passkeys/{laptop.CredentialId}"), HttpStatusCode.Conflict);
        Assert.Equal("last_passkey", refused["code"]!.GetValue<string>());
        Assert.Contains("Add another passkey first", refused["detail"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Single(await ListAsync(client));

        await RegisterAsync(client, phone, new { });
        Assert.Equal(2, (await ListAsync(client)).Count);

        var renamed = await ControlPlaneApp.Ok(client.PatchAsJsonAsync($"/api/me/passkeys/{laptop.CredentialId}", new { name = "  Work laptop " }));
        Assert.Equal("Work laptop", renamed["name"]!.GetValue<string>());
        await ControlPlaneApp.Expect(await client.PatchAsJsonAsync($"/api/me/passkeys/{laptop.CredentialId}", new { name = " " }), HttpStatusCode.BadRequest);
        await ControlPlaneApp.Expect(await client.PatchAsJsonAsync($"/api/me/passkeys/{laptop.CredentialId}", new { name = new string('x', 61) }), HttpStatusCode.BadRequest);

        // Signing in with one moves its last use, and the name stays.
        await ControlPlaneApp.Expect(await client.PostAsync("/api/auth/logout", null), HttpStatusCode.NoContent);
        var before = (await ControlPlaneApp.Expect(await app.Client().GetAsync("/api/me/passkeys"), HttpStatusCode.Unauthorized));
        Assert.Equal("unauthenticated", before["code"]!.GetValue<string>());
        await LoginAsync(client, laptop);
        var listed = await ListAsync(client);
        Assert.Equal("Work laptop", listed.Single(p => p!["id"]!.GetValue<string>() == laptop.CredentialId)!["name"]!.GetValue<string>());

        await ControlPlaneApp.Expect(await client.DeleteAsync($"/api/me/passkeys/{phone.CredentialId}"), HttpStatusCode.NoContent);
        Assert.Equal(laptop.CredentialId, Assert.Single(await ListAsync(client))!["id"]!.GetValue<string>());
        Assert.Equal(1, (await ControlPlaneApp.Ok(client.GetAsync("/api/me")))["passkeys"]!.GetValue<int>());
    }

    [Fact]
    public async Task Someone_elses_passkey_or_one_that_does_not_exist_is_not_found()
    {
        using var mine = new SoftwareAuthenticator();
        var client = app.Client();
        await RegisterAsync(client, mine, new { email = "dean@frostaura.net", displayName = "Dean" });
        await ControlPlaneApp.Expect(await client.DeleteAsync("/api/me/passkeys/AAAA"), HttpStatusCode.NotFound);
        await ControlPlaneApp.Expect(await client.PatchAsJsonAsync("/api/me/passkeys/not*base64", new { name = "x" }), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task A_real_passkey_of_a_second_person_is_not_found_by_the_first()
    {
        using var mine = new SoftwareAuthenticator();
        using var theirs = new SoftwareAuthenticator();
        using var theirSpare = new SoftwareAuthenticator();
        var me = app.Client();
        var them = app.Client();
        await RegisterAsync(me, mine, new { email = "dean@frostaura.net", displayName = "Dean" });
        // Endgame is invite-only after its first person: the second registers with an invitation.
        await ControlPlaneApp.Created(me.PostAsJsonAsync("/api/organisations", new { name = "FrostAura", slug = "frostaura" }));
        await me.DivisionAsync("frostaura", "labs");
        var invitation = await ControlPlaneApp.Ok(me.PostAsJsonAsync("/api/members", new { scope = "frostaura/labs", email = "iris@example.com", displayName = "Iris", role = "builder" }));
        // Two of theirs, so a removal that reached across people would succeed rather than stop at "the last one".
        await RegisterAsync(them, theirs, new { email = "iris@example.com", invitationCode = invitation["invitationCode"]!.GetValue<string>() });
        await RegisterAsync(them, theirSpare, new { });

        // Never listed to me, never read by its id, renamed or removed by me: to me it does not exist.
        Assert.DoesNotContain(await ListAsync(me), p => p!["id"]!.GetValue<string>() == theirs.CredentialId);
        var read = await me.GetAsync($"/api/me/passkeys/{theirs.CredentialId}");
        Assert.Contains(read.StatusCode, new[] { HttpStatusCode.NotFound, HttpStatusCode.MethodNotAllowed });
        await ControlPlaneApp.Expect(await me.PatchAsJsonAsync($"/api/me/passkeys/{theirs.CredentialId}", new { name = "Mine now" }), HttpStatusCode.NotFound);
        await ControlPlaneApp.Expect(await me.DeleteAsync($"/api/me/passkeys/{theirs.CredentialId}"), HttpStatusCode.NotFound);

        // Theirs are untouched: both still there, the name never set.
        var listed = await ListAsync(them);
        Assert.Equal(2, listed.Count);
        Assert.Null(listed.Single(p => p!["id"]!.GetValue<string>() == theirs.CredentialId)!["name"]);
        Assert.Equal(mine.CredentialId, Assert.Single(await ListAsync(me))!["id"]!.GetValue<string>());
    }

    [Theory]
    [InlineData(new[] { "internal" }, true, false, "synced")]
    [InlineData(new[] { "internal", "hybrid" }, false, false, "device")]
    [InlineData(new[] { "usb", "nfc" }, false, false, "security-key")]
    [InlineData(new[] { "hybrid" }, false, false, "phone")]
    [InlineData(new string[0], false, false, "unknown")]
    [InlineData(new string[0], false, true, "synced")]
    public void Where_a_passkey_lives_is_read_from_what_its_authenticator_reported(string[] transports, bool eligible, bool backedUp, string kind) =>
        Assert.Equal(kind, PasskeyService.KindOf(transports, eligible, backedUp));
}
