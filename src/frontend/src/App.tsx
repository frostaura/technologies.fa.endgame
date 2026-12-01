import { Suspense, lazy, useEffect } from "react";
import { Failed, Loading, NotFoundPage, Skeleton } from "@/components/states";
import { errorStatus, describeError } from "@/lib/queryState";
import { matchRoute, navigate, paths, useLocation, type Route } from "@/lib/router";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useGetMeQuery } from "@/store/api";
import { SignInView } from "@/features/auth/SignInView";
import { HomeView } from "@/features/home/HomeView";
import { AppShell } from "@/features/shell/AppShell";

/** Every screen but the org chart loads when first opened, so the console opens fast. */
const AppView = lazy(() => import("@/features/apps/AppView").then((x) => ({ default: x.AppView })));
const OperatorAccessView = lazy(() => import("@/features/audit/OperatorAccessView").then((x) => ({ default: x.OperatorAccessView })));
const CreditsView = lazy(() => import("@/features/credits/CreditsView").then((x) => ({ default: x.CreditsView })));
const RunView = lazy(() => import("@/features/runs/RunView").then((x) => ({ default: x.RunView })));
const SecretsView = lazy(() => import("@/features/secrets/SecretsView").then((x) => ({ default: x.SecretsView })));
const StartView = lazy(() => import("@/features/start/StartView").then((x) => ({ default: x.StartView })));
const SystemRoute = lazy(() => import("@/features/status/SystemRoute").then((x) => ({ default: x.SystemRoute })));
const VerdictView = lazy(() => import("@/features/verdict/VerdictView").then((x) => ({ default: x.VerdictView })));
const AutonomyView = lazy(() => import("@/features/autonomy/AutonomyView").then((x) => ({ default: x.AutonomyView })));
const EmployeeView = lazy(() => import("@/features/workforce/EmployeeView").then((x) => ({ default: x.EmployeeView })));
const HireView = lazy(() => import("@/features/workforce/HireView").then((x) => ({ default: x.HireView })));
const HiresView = lazy(() => import("@/features/workforce/HiresView").then((x) => ({ default: x.HiresView })));
const PeopleView = lazy(() => import("@/features/people/PeopleView").then((x) => ({ default: x.PeopleView })));
const AssistantsView = lazy(() => import("@/features/assistants/AssistantsView").then((x) => ({ default: x.AssistantsView })));
const NotificationsView = lazy(() => import("@/features/notifications/NotificationsView").then((x) => ({ default: x.NotificationsView })));
const SuggestionsView = lazy(() => import("@/features/suggestions/SuggestionsView").then((x) => ({ default: x.SuggestionsView })));
const OperatorView = lazy(() => import("@/features/operator/OperatorView").then((x) => ({ default: x.OperatorView })));
const ManageView = lazy(() => import("@/features/tree/ManageView").then((x) => ({ default: x.ManageView })));
const AccountView = lazy(() => import("@/features/account/AccountView").then((x) => ({ default: x.AccountView })));

/** The session decides what renders: signed out is the sign-in screen, never a broken console. */
export function App() {
  const me = useGetMeQuery(undefined);
  const { pathname } = useLocation();
  const route = matchRoute(pathname);
  const signedOut = me.isError && errorStatus(me.error) === 401;

  // After a sign-out the query keeps its last answer beside the 401, so "has data" is not "signed in".
  const signedIn = !me.isError && me.data !== undefined;

  // Keep the address honest: a signed-out visitor sits at /sign-in, a signed-in one never does.
  useEffect(() => {
    if (signedOut && route.name !== "sign-in") navigate(paths.signIn(), { replace: true });
    else if (signedIn && route.name === "sign-in") navigate(paths.home(), { replace: true });
  }, [signedOut, signedIn, route.name]);

  if (signedOut) return <SignInView />;
  if (me.isError) {
    return (
      <main className="mx-auto flex min-h-screen max-w-form flex-col justify-center gap-4 px-4">
        <img src="/brand/endgame-mark.svg" alt="" width={40} height={40} className="size-10" />
        <Failed title="Endgame could not check who you are" reason={describeError(me.error)} status={errorStatus(me.error)} onRetry={() => void me.refetch()} />
      </main>
    );
  }
  // At the sign-in address the visitor is most likely signed out: no console frame to flash before the sign-in screen.
  if (!me.data)
    return route.name === "sign-in" ? (
      <Loading label="Opening Endgame" className="flex min-h-screen flex-col gap-6 px-4 py-8 sm:px-8">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-64 rounded-md" />
      </Loading>
    ) : (
      <Opening label="Opening Endgame" />
    );

  // A crash anywhere inside a screen is caught here at worst, never a blank page.
  return (
    <ErrorBoundary name="This screen" variant="route" resetKey={pathname}>
      <Suspense fallback={<Opening label="Opening the screen" />}>
        <Screen route={route} />
      </Suspense>
    </ErrorBoundary>
  );
}

/**
 * The console opening, or a screen's code arriving: the page's skeleton inside the shell itself, so the header, and on a
 * desktop the conversation pane's column (or its rail), are where they will be from the first paint — never a full-width
 * skeleton that the pane then pushes 416 px narrower (conversation #42, at 1,280 and 1,512).
 */
function Opening({ label }: { label: string }) {
  return (
    <AppShell crumbs={[]}>
      <Loading label={label} className="flex flex-col gap-6">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 rounded-lg" />
        <Skeleton className="h-64 rounded-md" />
      </Loading>
    </AppShell>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case "home":
    case "sign-in":
      return <HomeView />;
    case "start":
      return <StartView />;
    case "run":
      return <RunView key={route.id} runId={route.id} />;
    case "idea":
      return <VerdictView key={route.id} ideaId={route.id} />;
    case "app":
      return <AppView key={route.id} appId={route.id} />;
    case "credits":
      return <CreditsView />;
    case "secrets":
      return <SecretsView />;
    case "operator-access":
      return <OperatorAccessView />;
    case "system":
      return <SystemRoute />;
    case "employee":
      return <EmployeeView key={route.id} employeeId={route.id} />;
    case "hire":
      return <HireView key={route.id} hireId={route.id} />;
    case "hires":
      return <HiresView />;
    case "autonomy":
      return <AutonomyView />;
    case "people":
      return <PeopleView />;
    case "assistants":
      return <AssistantsView />;
    case "notifications":
      return <NotificationsView />;
    case "suggestions":
      return <SuggestionsView />;
    case "operator":
      return <OperatorView />;
    case "tree":
      return <ManageView />;
    case "account":
      return <AccountView />;
    default:
      return <NotFound />;
  }
}

function NotFound() {
  return (
    <AppShell crumbs={[{ label: "Not found" }]}>
      <NotFoundPage title="Nothing lives at this address">The link may be old, or the thing it pointed to was removed.</NotFoundPage>
    </AppShell>
  );
}
