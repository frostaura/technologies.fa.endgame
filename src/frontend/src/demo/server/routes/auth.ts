import { me } from "../access";
import { area, conflict, forbidden, invalid, isEmail, noContent, notFound, ok, problem, Refusal, str } from "../http";
import { meView } from "../views";
import { newId, uuidFor, type DemoPasskey, type DemoUser, type World } from "../world";

/** A demo account's passkeys (`PasskeyService.ListAsync`), newest first: its kept list, or one plain row per counted passkey. */
export function passkeysOf(u: DemoUser): DemoPasskey[] {
  if (!u.passkeyList) {
    u.passkeyList = Array.from({ length: u.passkeys }, (_, i) => ({
      id: b64(`passkey:${u.id}:${i}`),
      name: null,
      kind: i === 0 ? "synced" : "device",
      createdAt: new Date(Date.UTC(2026, 9, 1 + i, 9)).toISOString(),
      lastUsedAt: null,
    }));
  }
  return [...u.passkeyList].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** A passkey the person just registered on "this device": synced, as a phone's or browser's password manager makes them. */
function addPasskey(world: World, u: DemoUser) {
  const list = passkeysOf(u);
  const now = new Date().toISOString();
  u.passkeyList = [...list, { id: b64(`passkey:${u.id}:${newId(world, "passkey")}`), name: null, kind: "synced", createdAt: now, lastUsedAt: now }];
  u.passkeys = u.passkeyList.length;
}

function passkeyOf(u: DemoUser, id: string): DemoPasskey {
  const p = passkeysOf(u).find((x) => x.id === id);
  if (!p) throw notFound("The passkey");
  return p;
}

/**
 * `AuthEndpoints.cs` (and `GET me`). Passkeys are simulated: the console's WebAuthn calls are
 * answered by the demo's "your device" sheet, which returns a credential whose id names the
 * account; the options and completions here check exactly what the real ones check.
 */

/** A registration under way: who it is for (the real one keeps this in a 5-minute cookie). */
let registering: { kind: "first" | "invitation" | "add"; userId: string; email: string; displayName: string } | null = null;

/** A reset of the demo: no passkey ceremony is half-way through. */
export function forgetRegistering() {
  registering = null;
}

const b64 = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function challenge(world: World) {
  return b64(newId(world, "challenge"));
}

function credentialId(body: Record<string, unknown>): string {
  const c = body.credential;
  if (!c || (typeof c !== "object" && typeof c !== "string")) throw invalid("Send the credential the authenticator returned, as 'credential'.");
  return typeof c === "string" ? c : String((c as { id?: unknown }).id ?? "");
}

area("AuthEndpoints", {
  "GET auth/options": (_req, { world }) => ok({ passkey: true, developmentSignIn: !!world.developmentSignIn }),

  "POST auth/passkey/register/options": (req, { world }) => {
    const email = (str(req.body, "email") ?? "").trim().toLowerCase();
    const displayName = (str(req.body, "displayName") ?? "").trim();
    const code = (str(req.body, "invitationCode") ?? "").trim();
    const signedIn = world.users.find((u) => u.id === world.sessionUserId);
    const fresh = world.organisations.length === 0 && world.users.length === 0;
    if (signedIn) {
      registering = { kind: "add", userId: signedIn.id, email: signedIn.email, displayName: signedIn.displayName };
    } else if (fresh) {
      if (!isEmail(email)) throw invalid("Give a valid e-mail address.");
      if (displayName.length > 200) throw invalid("A display name is at most 200 characters.");
      registering = { kind: "first", userId: uuidFor(`user:${email}`), email, displayName: displayName || (email.split("@")[0] ?? email) };
    } else if (code) {
      if (!isEmail(email)) throw invalid("Give a valid e-mail address.");
      const u = world.users.find((x) => x.email === email);
      if (!u?.invitation || u.invitation.code !== code || new Date(u.invitation.expiresAt).getTime() < Date.now())
        throw forbidden("That invitation code is not valid for this e-mail address, or it has expired.");
      registering = { kind: "invitation", userId: u.id, email, displayName: displayName || u.displayName };
    } else {
      throw forbidden("Endgame is invite-only. Sign in, or register with the invitation code you were sent.");
    }
    return ok({
      publicKey: {
        rp: { name: "Endgame", id: "endgame.example" },
        user: { id: b64(registering.userId), name: registering.email, displayName: registering.displayName },
        challenge: challenge(world),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        timeout: 60000,
        attestation: "none",
        authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
        excludeCredentials: [],
      },
    });
  },

  "POST auth/passkey/register/complete": (req, { world }) => {
    if (!registering) throw invalid("No passkey registration is under way; ask for registration options first.");
    const id = credentialId(req.body);
    const r = registering;
    if (!id.endsWith(r.userId)) throw forbidden("The passkey was not created for this registration.");
    if (r.kind === "first") {
      if (world.users.length > 0) throw conflict("Someone has already registered first; ask them for an invitation.");
      const first: DemoUser = { id: r.userId, displayName: r.displayName, email: r.email, passkeys: 0, passkeyList: [], isOperator: false, invitation: null };
      world.users.push(first);
      addPasskey(world, first);
    } else {
      const u = world.users.find((x) => x.id === r.userId);
      if (!u) throw new Refusal(problem(404, "not_found", "Not found", "The account was not found, or you cannot see it."));
      addPasskey(world, u);
      if (r.kind === "invitation") u.invitation = null;
    }
    if (!world.device.includes(r.userId)) world.device.push(r.userId);
    registering = null;
    world.sessionUserId = r.userId;
    world.changed.push("Me", "Passkeys", "Tree", "Credits", "Members");
    return ok(meView(world, me(world)));
  },

  "POST auth/passkey/login/options": (_req, { world }) => ok({ publicKey: { challenge: challenge(world), rpId: "endgame.example", timeout: 60000, userVerification: "preferred", allowCredentials: [] } }),

  "POST auth/passkey/login/complete": (req, { world }) => {
    const id = credentialId(req.body);
    const u = world.users.find((x) => id.endsWith(x.id) && x.passkeys > 0);
    if (!u) throw new Refusal(problem(401, "passkey_rejected", "Sign-in failed", "That passkey could not be verified."));
    // The device's passkey for this account: the newest one it made signed them in.
    const used = passkeysOf(u)[0];
    if (used) used.lastUsedAt = new Date().toISOString();
    world.sessionUserId = u.id;
    world.entered = [];
    world.changed.push("Me", "Tree", "Credits");
    return ok(meView(world, u));
  },

  // The development sign-in does not exist, exactly as on a deployment without it — except in the
  // one scenario that plays a development deployment (`MapDevLoginIfEnabled`).
  "POST auth/development": (req, { world }) => {
    if (!world.developmentSignIn) return problem(404, "not_found", "Not found", "There is nothing at this address.");
    const email = (str(req.body, "email") ?? world.developmentSignIn.email).trim().toLowerCase();
    let u = world.users.find((x) => x.email === email);
    if (!u) {
      const fresh = world.organisations.length === 0 && world.users.length === 0;
      const name = (str(req.body, "displayName") ?? "").trim() || (fresh ? "Development owner" : (email.split("@")[0] ?? email));
      u = { id: uuidFor(`user:${email}`), displayName: name, email, passkeys: 0, isOperator: false, invitation: null };
      world.users.push(u);
    }
    world.sessionUserId = u.id;
    world.entered = [];
    world.changed.push("Me", "Tree", "Credits");
    return ok(meView(world, u));
  },

  "POST auth/logout": (_req, { world }) => {
    world.sessionUserId = null;
    world.entered = [];
    return noContent();
  },

  "GET me/passkeys": (_req, { world }) => ok(passkeysOf(me(world))),

  "PATCH me/passkeys/{id}": (req, { world }) => {
    const u = me(world);
    const p = passkeyOf(u, req.params.id ?? "");
    const name = (str(req.body, "name") ?? "").trim();
    if (name.length === 0 || name.length > 60) throw invalid("A passkey's name is 1 to 60 characters.");
    p.name = name;
    world.changed.push("Passkeys");
    return ok(p);
  },

  "DELETE me/passkeys/{id}": (req, { world }) => {
    const u = me(world);
    const p = passkeyOf(u, req.params.id ?? "");
    if (passkeysOf(u).length <= 1)
      throw new Refusal(problem(409, "last_passkey", "Your last passkey cannot be removed", "It is the only way you sign in to Endgame. Add another passkey first, then remove this one."));
    u.passkeyList = passkeysOf(u).filter((x) => x.id !== p.id);
    u.passkeys = u.passkeyList.length;
    world.changed.push("Passkeys", "Me");
    return noContent();
  },

  "GET me": (_req, { world }) => {
    // The control plane did not answer (ID-05): a gateway's bare 503, not "signed out".
    if (world.sessionCheckFailures) {
      world.sessionCheckFailures -= 1;
      return { status: 503 };
    }
    return ok(meView(world, me(world)));
  },
});
