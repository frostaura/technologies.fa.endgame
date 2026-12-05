using Endgame.Application.Common;
using Endgame.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace Endgame.Infrastructure.Identity;

/// <summary>
/// One of the signed-in person's passkeys (<c>GET /api/me/passkeys</c>, console-desktop #27).
/// </summary>
/// <param name="Id">The credential id, base64url: what rename and remove name it by.</param>
/// <param name="Name">The name its owner gave it; null until they give one.</param>
/// <param name="Kind">Where it lives, from what the authenticator reported: <c>synced</c> (a password manager that carries it to the
/// person's other devices), <c>device</c> (built into one phone or computer), <c>security-key</c> (a key plugged in or tapped),
/// <c>phone</c> (a phone nearby, by scanning a code) or <c>unknown</c>.</param>
/// <param name="CreatedAt">When it was registered.</param>
/// <param name="LastUsedAt">When it last signed the person in; null before its first sign-in.</param>
public sealed record PasskeyView(string Id, string? Name, string Kind, DateTimeOffset CreatedAt, DateTimeOffset? LastUsedAt);

/// <summary>A new name for a passkey, 1 to <see cref="PasskeyService.MaxNameLength"/> characters.</summary>
public sealed record PasskeyRenameRequest(string? Name);

/// <summary>
/// The signed-in person's own passkeys: listed with where each lives and when it was made and last used, renamed, and removed —
/// never the last one, so nobody locks themselves out of an invite-only platform with no passwords.
/// </summary>
public sealed class PasskeyService(EndgameDbContext db, UserManager<EndgameUser> users, TimeProvider clock)
{
    public const int MaxNameLength = 60;

    /// <summary>Every passkey on the account, newest first.</summary>
    public async Task<IReadOnlyList<PasskeyView>> ListAsync(EndgameUser user, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(user);
        var passkeys = await users.GetPasskeysAsync(user);
        var uses = await db.PasskeyUses.AsNoTracking().Where(u => u.UserId == user.Id).ToListAsync(cancellationToken);
        return passkeys
            .OrderByDescending(p => p.CreatedAt)
            .Select(p => new PasskeyView(Encode(p.CredentialId), string.IsNullOrWhiteSpace(p.Name) ? null : p.Name, KindOf(p.Transports, p.IsBackupEligible, p.IsBackedUp), p.CreatedAt,
                uses.FirstOrDefault(u => u.CredentialId.AsSpan().SequenceEqual(p.CredentialId))?.LastUsedAt))
            .ToList();
    }

    /// <summary>Gives a passkey a name of its owner's choosing.</summary>
    public async Task<PasskeyView> RenameAsync(EndgameUser user, string id, string? name, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(user);
        var trimmed = name?.Trim() ?? "";
        if (trimmed.Length is 0 or > MaxNameLength)
        {
            throw EndgameProblem.Invalid($"A passkey's name is 1 to {MaxNameLength} characters.");
        }

        var passkey = await RequireAsync(user, id);
        passkey.Name = trimmed;
        Succeeded(await users.AddOrUpdatePasskeyAsync(user, passkey));
        return (await ListAsync(user, cancellationToken)).Single(p => p.Id == id);
    }

    /// <summary>Removes a passkey; refused for the account's last one, which is all that signs the person in.</summary>
    public async Task RemoveAsync(EndgameUser user, string id, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(user);
        var passkey = await RequireAsync(user, id);
        if ((await users.GetPasskeysAsync(user)).Count <= 1)
        {
            throw new EndgameProblem(409, "last_passkey", "Your last passkey cannot be removed",
                "It is the only way you sign in to Endgame. Add another passkey first, then remove this one.");
        }

        Succeeded(await users.RemovePasskeyAsync(user, passkey.CredentialId));
        await db.PasskeyUses.Where(u => u.UserId == user.Id && u.CredentialId == passkey.CredentialId).ExecuteDeleteAsync(cancellationToken);
    }

    /// <summary>The passkey just signed the person in (or was just registered, which signs them in).</summary>
    public async Task RecordUseAsync(EndgameUser user, byte[] credentialId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(user);
        ArgumentNullException.ThrowIfNull(credentialId);
        var now = clock.GetUtcNow();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO user_passkey_uses (credential_id, user_id, last_used_at) VALUES ({credentialId}, {user.Id}, {now})
            ON CONFLICT (credential_id) DO UPDATE SET last_used_at = EXCLUDED.last_used_at, user_id = EXCLUDED.user_id
            """, cancellationToken);
    }

    /// <summary>
    /// Where a passkey lives, from what its authenticator reported when it was made: backup-eligible means a password manager
    /// syncs it; otherwise the transports say a security key, this device's own authenticator, or a phone reached by a code.
    /// </summary>
    public static string KindOf(IReadOnlyCollection<string>? transports, bool backupEligible, bool backedUp)
    {
        var t = transports ?? [];
        if (backupEligible || backedUp)
        {
            return "synced";
        }

        if (t.Any(x => x is "usb" or "nfc" or "ble" or "smart-card"))
        {
            return "security-key";
        }

        if (t.Contains("internal"))
        {
            return "device";
        }

        return t.Contains("hybrid") ? "phone" : "unknown";
    }

    public static string Encode(byte[] credentialId) => WebEncoders.Base64UrlEncode(credentialId);

    private async Task<UserPasskeyInfo> RequireAsync(EndgameUser user, string id)
    {
        byte[] credentialId;
        try
        {
            credentialId = WebEncoders.Base64UrlDecode(id ?? "");
        }
        catch (FormatException)
        {
            throw EndgameProblem.NotFound("The passkey");
        }

        return credentialId.Length == 0 ? throw EndgameProblem.NotFound("The passkey")
            : await users.GetPasskeyAsync(user, credentialId) ?? throw EndgameProblem.NotFound("The passkey");
    }

    private static void Succeeded(IdentityResult result)
    {
        if (!result.Succeeded)
        {
            throw EndgameProblem.Conflict(string.Join(" ", result.Errors.Select(e => e.Description)));
        }
    }
}
