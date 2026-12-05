import { useEffect, useEffectEvent, useState, type JSX } from "react";
import { ArrowLeft, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { answersReleased, holdingAnswers } from "../host";
import { deviceFor } from "./device";
import { EdgeDocument } from "./EdgeDocument";
import {
  applyAuthInfo,
  authProblems,
  displayNameFor,
  normaliseEmail,
  renderAuthPage,
  renderMessagePage,
  renderOutagePage,
  OUTAGE,
  renderUnavailablePage,
  retryAfter,
  UNAVAILABLE_COPY,
  type AppAuthInfo,
  type AuthAction,
  type AuthPageConfig,
} from "./edgePages";
import { addressesOf, addressFor, noAppLinks, resolve, restOf } from "./gate";
import { personOf } from "./readingList";
import { HostedAppPage } from "./AppPages";
import type { HostedContext, HostedVisitor } from "./types";

export type { HostedApp, HostedAppState, HostedContext, HostedVisitor, PasskeyPrompt } from "./types";

/** The platform's own origin in the demo's world (the path form's host). */
export const DEMO_PLATFORM_ORIGIN = "https://endgame.example";

/**
 * An app id the Edge knows nothing about: its "There is no app at this address" page (404), drawn the
 * full height of the window as any Edge page is. "Go to Endgame" opens the console.
 */
export function HostedUnknownApp({ appId, openConsole }: { appId: string; openConsole: (route: string) => void }): JSX.Element {
  return (
    <div className="flex min-h-screen flex-col bg-ground" data-testid="hosted-unknown">
      {/* The same frame as every other Edge page, with its way back (console-small 51). */}
      <BrowserBar address={DEMO_PLATFORM_ORIGIN} title={`${UNAVAILABLE_COPY.NoApp.title} · Endgame`} onBack={() => openConsole("/")} />
      <EdgeDocument
        html={renderUnavailablePage("NoApp", noAppLinks(DEMO_PLATFORM_ORIGIN))}
        docKey={`unknown:${appId}`}
        title={`${UNAVAILABLE_COPY.NoApp.title} · Endgame`}
        onAction={async (action) => {
          if (action.kind !== "follow") return;
          const url = new URL(action.href, DEMO_PLATFORM_ORIGIN);
          openConsole(url.pathname + url.search);
        }}
      />
    </div>
  );
}

/**
 * The slim browser frame over every page a visitor meets: the way back to the console, and the address they used. On a
 * phone the address takes a row of its own and is shown whole, wrapping where it must, never cut to "https://endga…"
 * (console-small 50); from a tablet up it sits beside the way back on one line.
 */
function BrowserBar({ address, title, onBack }: { address: string; title: string; onBack: () => void }): JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-surface px-4 py-2">
      <Button variant="quiet" size="sm" className="-ml-3" onClick={onBack}>
        <ArrowLeft className="size-4" aria-hidden />
        Back to Endgame
      </Button>
      <div className="flex min-w-0 basis-full items-center gap-2 rounded-sm border bg-ground px-3 py-2 text-ink-body sm:flex-1 sm:basis-0 sm:rounded-full sm:px-4">
        <Lock className="size-4 shrink-0 text-ink-muted" aria-hidden />
        <span className="min-w-0 break-normal font-mono text-xs sm:truncate" data-testid="hosted-address" title={title}>
          {/* A line breaks only after a "/" (or, in a query, after "?", "&" or an encoded "/"), never inside a word ("learni /
              ng"): a sign-in's long `returnTo` pushed the page 3 px sideways at 375. */}
          {address.split(/(?<=[^:/]\/|\?|&|%2F)/).map((part, i) => (
            <span key={i}>
              {i > 0 && <wbr />}
              {part}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

/** How long a sleeping app takes to wake when the demo does not say. */
export const DEFAULT_WAKE_MS = 2000;

const closedPrompt = () => new DOMException("The passkey prompt was closed.", "NotAllowedError");

/**
 * A hosted app as a visitor meets it: a slim browser frame with the address they used, and below it
 * whatever Endgame's Edge would answer — its own sign-in, sign-up or unavailable page, or the app.
 */
export function HostedAppView({ ctx }: { ctx: HostedContext }): JSX.Element {
  const { app, visitor } = ctx;
  const addresses = addressesOf(app);
  const [wokenApp, setWokenApp] = useState<string | null>(null);
  const resolved = resolve({ app, form: ctx.form, rest: ctx.rest, visitor, awake: wokenApp === app.id });
  const { outcome } = resolved;
  const waking = outcome.kind === "app" && outcome.wake;
  const signingOut = outcome.kind === "sign-out" ? outcome.location : null;
  const wakeMs = ctx.wakeMs ?? DEFAULT_WAKE_MS;

  const woke = useEffectEvent(() => ctx.onWake?.());
  useEffect(() => {
    if (!waking) return;
    // A step that holds answers (HOST-01's "waking") holds the wake too; the timer starts once they
    // are let go. With nothing held it starts at once, in this effect, so the wait is exactly wakeMs.
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      if (cancelled) return;
      timer = setTimeout(() => {
        setWokenApp(app.id);
        woke();
      }, wakeMs);
    };
    if (holdingAnswers()) void answersReleased().then(start);
    else start();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [waking, app.id, wakeMs]);

  // `_endgame/auth/sign-out`: the session ends, and the Edge sends the visitor straight back.
  const signOut = useEffectEvent((location: string) => {
    if (visitor.kind === "end-user") deviceFor(app.id).passkeyFor = visitor;
    ctx.onVisitorChange({ kind: "signed-out", displayName: null, email: null });
    ctx.navigate(restOf(addresses, location)?.rest ?? "");
  });
  useEffect(() => {
    if (signingOut !== null) signOut(signingOut);
  }, [signingOut]);

  const site = new URL(addresses.pathHome).host;

  // "This page tries again by itself": the slow page asks the Edge again after its Retry-After.
  const [retries, setRetries] = useState(0);
  const slow = outcome.kind === "unavailable" && outcome.reason === "Slow";
  useEffect(() => {
    if (!slow) return;
    const timer = setTimeout(() => setRetries((n) => n + 1), (retryAfter("Slow") ?? 3) * 1000);
    return () => clearTimeout(timer);
  }, [slow, retries]);

  /** Signed in or registered: the demo remembers who, and the page goes to `returnTo`. */
  function finish(next: HostedVisitor, returnTo: string) {
    ctx.onVisitorChange(next);
    ctx.navigate(restOf(addresses, returnTo)?.rest ?? "");
  }

  async function answer(action: AuthAction, config: AuthPageConfig | null): Promise<void> {
    if (action.kind === "follow") {
      const url = new URL(action.href, resolved.address);
      const target = restOf(addresses, url.href);
      if (target) ctx.navigate(target.rest);
      // The console's own addresses ("Go to Endgame", the app's page, credits) open the console.
      else if (url.origin === new URL(addresses.pathHome).origin) (ctx.openConsole ?? (() => ctx.exit()))(url.pathname + url.search);
      return;
    }
    if (!config) return;
    const device = deviceFor(app.id);

    if (action.kind === "member-passkey") {
      if (!(await ctx.passkey({ action: "sign-in", site, account: null }))) throw closedPrompt();
      finish(ctx.memberAccount ?? { kind: "member", displayName: visitor.displayName, email: visitor.email }, config.returnTo);
      return;
    }

    if (action.kind === "dev-member") {
      const member = ctx.developmentMember?.(normaliseEmail(action.email));
      if (!member) throw new Error(authProblems.passkeyNotVerified);
      finish(member, config.returnTo);
      return;
    }

    if (action.kind === "dev-visitor") {
      // `AppIdentityService.DevelopmentSignInAsync`: still within the app's access rule.
      const email = normaliseEmail(action.email);
      if (app.access === "private") throw new Error(authProblems.privateApp);
      if (app.access === "shared" && !(ctx.isShared?.(email) ?? false)) throw new Error(authProblems.notShared);
      const user: HostedVisitor = { kind: "end-user", displayName: displayNameFor(action.displayName, email), email };
      device.registered.add(email);
      finish(user, config.returnTo);
      return;
    }

    if (action.kind === "visitor-passkey") {
      if (!(await ctx.passkey({ action: "sign-in", site, account: null }))) throw closedPrompt();
      const user = ctx.returningEndUser !== undefined ? ctx.returningEndUser : device.passkeyFor;
      if (!user) throw new Error(authProblems.passkeyNotVerified);
      if (app.access === "private") throw new Error(authProblems.privateApp);
      if (app.access === "shared" && user.stillShared === false) throw new Error(authProblems.notShared);
      finish({ ...user, kind: "end-user" }, config.returnTo);
      return;
    }

    // Sign-up: the options call checks everything first; only then does the device make a passkey.
    if (app.access === "private") throw new Error(authProblems.privateApp);
    const email = normaliseEmail(action.email);
    if (app.access === "shared") {
      const refusal = action.invitationCode ? ctx.checkInvitation(email, action.invitationCode) : authProblems.invitation;
      if (refusal !== null) throw new Error(refusal);
    }
    if (ctx.isRegistered ? ctx.isRegistered(email) : device.registered.has(email)) throw new Error(authProblems.alreadyRegistered);
    const displayName = displayNameFor(action.displayName, email);
    if (!(await ctx.passkey({ action: "register", site, account: email }))) throw closedPrompt();
    const user: HostedVisitor = { kind: "end-user", displayName, email, justRegistered: true };
    device.registered.add(email);
    // Signing in again later with the passkey, they are a returning member, no longer brand new.
    device.passkeyFor = { kind: "end-user", displayName, email };
    finish(user, config.returnTo);
  }

  let body: JSX.Element;
  let tabTitle: string;
  if (outcome.kind === "app" && !outcome.wake) {
    const here = new URL(resolved.address);
    tabTitle = app.name;
    body = (
      <HostedAppPage
        app={app}
        appId={app.id}
        appName={app.name}
        me={outcome.session === null ? null : personOf(visitor)}
        rest={resolved.rest}
        here={here.pathname + here.search}
        addressOf={(rest) => addressFor(addresses, resolved.form, rest)}
        navigate={ctx.navigate}
      />
    );
  } else if (outcome.kind === "app" || outcome.kind === "sign-out") {
    // Waking (the Edge holds the request until the app answers) or about to be sent back.
    tabTitle = resolved.address;
    body = (
      // What a browser shows while the Edge holds the request: no page yet (the Edge draws none while
      // it wakes the app), its loading line under the address, and its status at the foot naming the
      // host it waits for — the one thing on screen, so a lesson rings it (visual review 6, frame #28).
      // Its status set in the middle of the empty page, not in a corner of a white void (visual review 8, frame #9).
      <div className="relative flex flex-1 items-center justify-center bg-surface p-6" data-testid="hosted-waiting" aria-busy="true">
        <span className="absolute left-0 top-0 h-0.5 w-1/3 animate-pulse bg-primary motion-reduce:animate-none" aria-hidden="true" />
        <p role="status" className="flex items-center gap-2.5 rounded-md border bg-ground px-4 py-3 text-base text-ink-body shadow-card" data-testid="hosted-waking-status">
          <span className="size-2 shrink-0 animate-pulse rounded-full bg-primary motion-reduce:animate-none" aria-hidden="true" />
          Waiting for {new URL(resolved.address).host}…
        </p>
      </div>
    );
  } else if (outcome.kind === "not-found") {
    // An empty 404: what the browser itself shows.
    tabTitle = new URL(resolved.address).host;
    body = (
      <div className="flex flex-1 flex-col items-start gap-3 bg-surface px-6 py-16 sm:px-16" data-testid="hosted-not-found">
        <h1 className="text-2xl font-semibold text-ink">This {new URL(resolved.address).host} page can’t be found</h1>
        <p className="text-sm text-ink-body">No webpage was found for the web address: {resolved.address}</p>
        <p className="text-xs text-ink-muted">HTTP ERROR 404</p>
      </div>
    );
  } else {
    let html: string;
    let prepare: ((doc: Document) => void) | undefined;
    let config: AuthPageConfig | null = null;
    if (outcome.kind === "unavailable") {
      html = renderUnavailablePage(outcome.reason, outcome.links);
      tabTitle = `${UNAVAILABLE_COPY[outcome.reason].title} · Endgame`;
    } else if (outcome.kind === "outage") {
      html = renderOutagePage();
      tabTitle = OUTAGE.title;
    } else if (outcome.kind === "message") {
      html = renderMessagePage(outcome.title, outcome.message, outcome.link, outcome.linkText);
      tabTitle = `${outcome.title} · Endgame`;
    } else {
      const pageConfig = outcome.config;
      const info: AppAuthInfo = {
        appName: app.name,
        organisationName: app.organisationName,
        signUp: app.access !== "private",
        invitationRequired: app.access === "shared",
        developmentSignIn: ctx.developmentSignIn === true,
      };
      config = pageConfig;
      html = renderAuthPage(outcome.page);
      prepare = (doc) => applyAuthInfo(doc, pageConfig, info);
      tabTitle = `${outcome.page === "sign-up" ? "Create your sign-in" : "Sign in"} · Endgame`;
    }
    body = (
      <EdgeDocument
        html={html}
        docKey={`${resolved.address}|${app.name}|${app.organisationName}|${app.access}|${retries}`}
        title={tabTitle}
        prepare={prepare}
        onAction={(action) => answer(action, config)}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-ground" data-testid="hosted-app">
      <BrowserBar address={resolved.address} title={tabTitle} onBack={ctx.exit} />
      <div className="h-0.5 bg-surface" aria-hidden>
        {/* Waking: the whole line, drawn from the first frame, breathing quietly until the app answers. */}
        {waking ? <div data-waking-bar="" className="h-full w-full animate-pulse bg-primary motion-reduce:animate-none" /> : null}
      </div>
      <div className="flex flex-1 flex-col">{body}</div>
    </div>
  );
}
