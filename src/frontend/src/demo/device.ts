import { useSyncExternalStore } from "react";

/**
 * "Your device": the passkey ceremonies, simulated. The console's own WebAuthn calls
 * (`navigator.credentials.create` and `.get`) are answered here, behind the demo seam, by a small
 * in-page sheet that asks the person to approve or cancel — so every sign-in, registration and
 * invitation flow can be walked without a real authenticator.
 *
 * Embedded in the academy the sheet answers the lesson, never a timer: it stays open until a step
 * approves it — by choosing on the sheet, or by waiting (a step's `wait`: the person approves while
 * the console waits). So what a step shows depends only on the steps played, and a step reached by
 * playing every step before it, by a link straight to it, or by the picture captured for it is the
 * same moment. Standalone with `device=auto`, it approves itself after a moment.
 */

export interface DeviceRequest {
  action: "sign-in" | "register";
  site: string;
  /** Registering: the account being created. Signing in: null. */
  account: string | null;
  /** Signing in: the accounts this device holds passkeys for. */
  choices: { id: string; label: string }[];
  resolve: (choice: string | null) => void;
}

let current: DeviceRequest | null = null;
const listeners = new Set<() => void>();
let autoApproveMs: number | null = null;
/** While a lesson waits: a request open now, or opened meanwhile, is approved after `approveAfterMs`. */
let approving: { afterMs: number } | null = null;

function emit() {
  for (const l of listeners) l();
}

export function setAutoApprove(ms: number | null) {
  autoApproveMs = ms;
}

/**
 * The lesson is waiting (`on`), as a person approving on their device: an open sheet is approved,
 * and so is one that opens before the wait ends. `afterMs` lets the sheet be seen first.
 */
export function approveWhileWaiting(on: boolean, afterMs = 0) {
  approving = on ? { afterMs } : null;
  if (on && current) approveSoon(current, afterMs);
}

/** Whether a sheet is open. */
export function deviceAsking(): boolean {
  return current !== null;
}

function approveSoon(req: DeviceRequest, ms: number) {
  const go = () => current === req && req.resolve(req.choices[0]?.id ?? "ok");
  if (ms <= 0) go();
  else setTimeout(go, ms);
}

/** A reset of the demo: a sheet still open is cancelled, as closing it would. */
export function cancelDeviceRequest() {
  current?.resolve(null);
}

/**
 * When the academy last put a new screen up (a lesson started, a step's `goto`), and when anything
 * was last pressed. A sign-in begun on the screen before — its press made, its request still on its
 * way when the screen changed — never opens its sheet over the new one (ID-02's sheet stood over its
 * branch's sign-in screen): the device is asked only for a press made on the screen now shown.
 */
let screenAt = -Infinity;
let pressAt = -Infinity;
/** How long after a new screen a request with no press behind it is taken for the screen before's. */
const STALE_MS = 3000;
export function newScreen() {
  screenAt = performance.now();
  current?.resolve(null);
}
/** Something was pressed on the screen shown now (a step's click, or the learner's own, wherever it lands). */
export function pressed() {
  pressAt = performance.now();
}

/** Ask "the device"; resolves with the chosen account id (or "ok"), or null when cancelled. */
export function askDevice(request: Omit<DeviceRequest, "resolve">): Promise<string | null> {
  if (screenAt > pressAt && performance.now() - screenAt < STALE_MS) return Promise.resolve(null);
  current?.resolve(null);
  return new Promise((resolve) => {
    const req: DeviceRequest = {
      ...request,
      resolve: (choice) => {
        if (current === req) current = null;
        emit();
        resolve(choice);
      },
    };
    current = req;
    emit();
    if (approving) approveSoon(req, approving.afterMs);
    else if (autoApproveMs !== null) approveSoon(req, autoApproveMs);
  });
}

export function useDeviceRequest(): DeviceRequest | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}

const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

function decode(buffer: unknown): string {
  try {
    return new TextDecoder().decode(buffer as ArrayBuffer);
  } catch {
    return "";
  }
}

/** A credential shaped like the browser's, whose id ends with the account's id. */
function credential(id: string, kind: "create" | "get") {
  const response =
    kind === "create"
      ? { clientDataJSON: bytes("{}"), attestationObject: bytes("demo"), getTransports: () => ["internal"] }
      : { clientDataJSON: bytes("{}"), authenticatorData: bytes("demo"), signature: bytes("demo"), userHandle: bytes(id) };
  return { id: `demo-passkey-${id}`, rawId: bytes(`demo-passkey-${id}`), type: "public-key", authenticatorAttachment: "platform", getClientExtensionResults: () => ({}), response };
}

/**
 * Replace the browser's WebAuthn calls with the device sheet. `accounts` says, at the moment of a
 * sign-in, which accounts this device holds passkeys for.
 */
export function installDevice(accounts: () => { id: string; label: string }[]) {
  window.addEventListener("click", pressed, true);
  const fake = {
    async create(options?: CredentialCreationOptions) {
      const pk = options?.publicKey;
      const userId = decode(pk?.user?.id);
      const choice = await askDevice({ action: "register", site: "endgame.example", account: pk?.user?.name ?? null, choices: [{ id: userId, label: pk?.user?.displayName ?? pk?.user?.name ?? "" }] });
      if (!choice) throw new DOMException("The operation either timed out or was not allowed.", "NotAllowedError");
      return credential(userId, "create");
    },
    async get() {
      const choices = accounts();
      const choice = await askDevice({ action: "sign-in", site: "endgame.example", account: null, choices });
      if (!choice) throw new DOMException("The operation either timed out or was not allowed.", "NotAllowedError");
      return credential(choice, "get");
    },
  };
  Object.defineProperty(navigator, "credentials", { value: fake, configurable: true });
  if (typeof window.PublicKeyCredential !== "function") {
    Object.defineProperty(window, "PublicKeyCredential", { value: function PublicKeyCredential() {}, configurable: true });
  }
}
