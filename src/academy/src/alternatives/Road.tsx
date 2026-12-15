import { useReducer, useState } from "react";
import { researchEstimate } from "./chat.ts";
import { START, STOPS, road, stopAt } from "./road.ts";

/**
 * Concept 4, "One step at a time": the road from a business name to an app people use. One large
 * card holds the step you are on and the one thing it needs; the road beside it shows how far you
 * have come. Earlier steps can be read again; nothing ahead can be skipped.
 */
export function Road() {
  const [state, dispatch] = useReducer(road, START);
  const [peek, setPeek] = useState<number | null>(null);
  const shown = peek ?? state.at;
  const stop = STOPS[shown] ?? STOPS[0];

  return (
    <div className="flex h-concept flex-col overflow-hidden bg-surface md:flex-row">
      <nav aria-label="The road" className="shrink-0 overflow-x-auto border-b bg-ground p-4 md:w-72 md:overflow-y-auto md:border-b-0 md:border-r md:p-6">
        <p className="hidden text-xs font-semibold uppercase text-ink-muted md:block">Your road to a first app</p>
        <ol className="flex gap-2 md:mt-4 md:flex-col md:gap-0">
          {STOPS.map((s, i) => {
            const done = i < state.at || (s.id === "public" && state.isPublic);
            const now = i === state.at;
            return (
              <li key={s.id} className="relative shrink-0 md:pb-5">
                {i < STOPS.length - 1 && <span aria-hidden="true" className={`absolute left-3.5 top-8 hidden h-full w-0.5 md:block ${done ? "bg-primary" : "bg-border-strong"}`} />}
                <button
                  type="button"
                  disabled={i > state.at}
                  onClick={() => setPeek(i === state.at ? null : i)}
                  aria-current={now ? "step" : undefined}
                  className={`relative flex min-h-touch items-center gap-3 rounded-full pr-3 text-left text-sm disabled:cursor-not-allowed ${shown === i ? "font-semibold text-ink" : done ? "text-ink-body" : "text-ink-muted"}`}
                >
                  <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${done ? "border-primary bg-primary text-primary-ink" : now ? "border-primary bg-surface text-primary-link" : "border-border-strong bg-surface text-ink-muted"}`}>
                    {done ? "✓" : i + 1}
                  </span>
                  <span className="hidden whitespace-nowrap md:inline">{s.label}</span>
                  <span className="sr-only md:hidden">{s.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto p-6 md:p-10">
        <p className="text-sm font-medium text-ink-muted">Step {shown + 1} of {STOPS.length}</p>
        <h3 className="mt-1 font-display text-3xl font-bold text-ink">{stop.label}</h3>
        <p className="mt-3 max-w-xl text-ink-body">{stop.why}</p>

        {peek !== null ? (
          <div className="mt-8 max-w-xl rounded-lg border bg-ground p-6">
            <p className="text-ink-body">{recap(STOPS[peek]?.id, state)}</p>
            <button type="button" onClick={() => setPeek(null)} className="mt-4 inline-flex min-h-touch items-center rounded-full bg-primary px-5 font-semibold text-primary-ink">Back to where I am</button>
          </div>
        ) : (
          <div className="mt-8 max-w-xl rounded-lg border bg-surface p-6 shadow-raised">
            <Stop state={state} dispatch={dispatch} />
            {state.refusal && <p role="alert" className="mt-4 rounded-md bg-attention-tint px-4 py-3 text-sm text-attention-text">{state.refusal}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function recap(id: string | undefined, s: typeof START): string {
  switch (id) {
    case "name": return `Your business is called ${s.business}.`;
    case "idea": return `You asked for: "${s.idea}".`;
    case "price": return `Research was priced at ${researchEstimate(s.idea)} credits before anything was spent.`;
    case "research": return "Theo read similar services and what people say they want, and checked it is something Endgame will build.";
    case "decide": return "You chose to build a small version.";
    case "build": return "Ada built it in six parts, checking each one.";
    case "try": return "You tried it. Nobody else could see it then.";
    case "invite": return `Invited: ${s.invited.join(", ") || "nobody yet"}.`;
    default: return "";
  }
}

type Dispatch = (a: Parameters<typeof road>[1]) => void;

function Stop({ state, dispatch }: { state: typeof START; dispatch: Dispatch }) {
  const [text, setText] = useState("");
  const [sure, setSure] = useState(false);
  const [kept, setKept] = useState(false);
  const primary = "inline-flex min-h-touch items-center rounded-full bg-primary px-6 font-semibold text-primary-ink shadow-press hover:bg-primary-hover";
  const quiet = "inline-flex min-h-touch items-center rounded-full border px-5 font-semibold text-ink hover:bg-ground";
  const field = (id: string, label: string, placeholder: string, onSubmit: () => void, button: string, type = "text") => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor={id} className="block text-sm font-medium text-ink">{label}</label>
      <input id={id} type={type} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="mt-2 min-h-touch w-full rounded-md border border-border-field px-4 text-lg text-ink focus:border-primary focus:outline-none" />
      <button type="submit" className={`${primary} mt-4`}>{button}</button>
    </form>
  );

  switch (stopAt(state)) {
    case "name":
      return field("road-name", "What is your business called?", "For example: Juniper & Co.", () => { dispatch({ type: "name", business: text }); setText(""); }, "That's the name");
    case "idea":
      return field("road-idea", `What would you like ${state.business} to have?`, "Customers order bread online for collection", () => { dispatch({ type: "idea", idea: text }); setText(""); }, "Next");
    case "price":
      return (
        <>
          <p className="text-ink-body">Researching <strong className="text-ink">"{state.idea}"</strong> costs about</p>
          <p className="mt-2 font-display text-5xl font-bold tabular-nums text-ink">{researchEstimate(state.idea)} <span className="text-xl font-semibold text-ink-muted">credits</span></p>
          <p className="mt-2 text-sm text-ink-muted">Nothing is spent until you press the button. Building it is priced separately, after the research.</p>
          <div className="mt-6 flex flex-wrap gap-3"><button type="button" className={primary} onClick={() => dispatch({ type: "continue" })}>Research it</button><button type="button" className={quiet} onClick={() => dispatch({ type: "drop" })}>Change my idea</button></div>
        </>
      );
    case "research":
      return (
        <>
          <ul className="space-y-2 text-ink-body">
            <li>✓ Looked at 9 similar services</li>
            <li>✓ Read what 120 people said they wanted</li>
            <li>✓ Checked it is something Endgame will build</li>
          </ul>
          <button type="button" className={`${primary} mt-6`} onClick={() => dispatch({ type: "continue" })}>See the recommendation</button>
        </>
      );
    case "decide":
      return (
        <>
          <p className="text-xs font-semibold uppercase text-success-text">Recommendation</p>
          <p className="mt-1 font-display text-2xl font-semibold text-ink">Build a small version first</p>
          <p className="mt-2 text-ink-body">People want this and the best ones keep it simple. Building the small version costs about <strong>40 credits</strong>; repairs to the team's own mistakes are never charged.</p>
          <div className="mt-6 flex flex-wrap gap-3"><button type="button" className={primary} onClick={() => dispatch({ type: "continue" })}>Build it · about 40 credits</button><button type="button" className={quiet} onClick={() => dispatch({ type: "drop" })}>Drop it</button></div>
        </>
      );
    case "build":
      return (
        <>
          <ol className="space-y-2">
            {["The pages people see", "Signing in", "Saving orders", "E-mails to customers", "Checking it all works", "A safety check"].map((p) => (
              <li key={p} className="flex items-center gap-3 text-ink-body"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-success" />{p}</li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-ink-muted">All six parts built and checked by Ada. Cost: 37 credits, under the estimate.</p>
          <button type="button" className={`${primary} mt-6`} onClick={() => dispatch({ type: "continue" })}>It's ready — let me try it</button>
        </>
      );
    case "try":
      return (
        <>
          <div className="rounded-md border-2 border-dashed border-border-strong p-5">
            <p className="font-display text-xl font-semibold text-ink">{state.business}</p>
            <p className="mt-1 text-sm text-ink-muted">{state.idea}</p>
            <p className="mt-3 text-xs font-semibold uppercase text-ink-muted">Only you can see this</p>
          </div>
          <div className="mt-6 flex flex-wrap gap-3"><button type="button" className={primary} onClick={() => dispatch({ type: "continue" })}>It works — next</button></div>
        </>
      );
    case "invite":
      return (
        <>
          {field("road-invite", "Invite someone by e-mail", "sam@example.com", () => { dispatch({ type: "invite", email: text }); setText(""); }, "Invite", "email")}
          {state.invited.length > 0 && <ul className="mt-4 space-y-1 text-sm text-ink-body">{state.invited.map((e) => <li key={e}>✓ {e} — invited</li>)}</ul>}
          <div className="mt-6 flex flex-wrap gap-3 border-t pt-4"><button type="button" className={quiet} onClick={() => dispatch({ type: "continue" })}>Next: opening it to everyone</button></div>
        </>
      );
    case "public":
      if (kept && !state.isPublic)
        return (
          <>
            <p className="font-display text-2xl font-semibold text-ink">Your first app is live for the people you invited.</p>
            <p className="mt-2 text-ink-body">It stays invite-only. You can open it to everyone whenever you like.</p>
            <div className="mt-6 flex flex-wrap gap-3"><button type="button" className={quiet} onClick={() => setKept(false)}>Open it to everyone after all</button><button type="button" className={quiet} onClick={() => { setKept(false); dispatch({ type: "restart" }); }}>Start another road</button></div>
          </>
        );
      return state.isPublic ? (
        <>
          <p className="font-display text-2xl font-semibold text-ink">{state.business} is open to everyone.</p>
          <p className="mt-2 text-ink-body">Your first app is live. Close it again at any time.</p>
          <button type="button" className={`${quiet} mt-6`} onClick={() => dispatch({ type: "restart" })}>Start another road</button>
        </>
      ) : (
        <>
          <p className="text-ink-body">Today {state.invited.length === 1 ? "one person you invited" : `${state.invited.length} people you invited`} can open it. You can stop here — many businesses do.</p>
          <label className="mt-4 flex min-h-touch items-start gap-3 text-sm text-ink">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1 h-5 w-5" />
            I understand anyone with the address will be able to open it.
          </label>
          <div className="mt-4 flex flex-wrap gap-3"><button type="button" className={primary} onClick={() => dispatch({ type: "public", confirmed: sure })}>Open it to everyone</button><button type="button" className={quiet} onClick={() => setKept(true)}>Keep it invite-only</button></div>
        </>
      );
  }
}
