import { useEffect, useRef, useState, type ReactNode } from "react";
import { interpret, researchEstimate, type Intent } from "./chat.ts";
import { AUDIENCE_WORDS, DECISIONS, HAPPENINGS, STATE_WORDS, WORLD, allApps, used, type App } from "./world.ts";
import { Initial, Meter, StateDot } from "./parts.tsx";

/**
 * Concept 1, "Just ask": the whole organisation as one conversation. There are no pages; every
 * answer is a sentence and, where there is something to do, a card with its buttons in it.
 */

type Card =
  | { kind: "estimate"; idea: string; credits: number }
  | { kind: "verdict"; idea: string }
  | { kind: "built"; idea: string }
  | { kind: "apps" }
  | { kind: "app"; app: App & { division: string } }
  | { kind: "money" }
  | { kind: "people" }
  | { kind: "key" }
  | { kind: "public" }
  | { kind: "status" };

interface Message {
  id: number;
  from: "you" | "org";
  text: string;
  card?: Card;
}

const SUGGESTIONS = ["What needs me today?", "I want customers to book a table online", "What have we spent?", "Who is working on what?"];

const APP_INDEX = Object.fromEntries(allApps().map((a) => [a.name.toLowerCase(), a.id]));

export function JustAsk() {
  const seq = useRef(1);
  const id = () => seq.current++;
  const [balance, setBalance] = useState(WORLD.balance);
  const [answered, setAnswered] = useState<Record<number, string>>({});
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>(() => [
    { id: 0, from: "org", text: `Good morning. Since yesterday Mira finished part 4 of class bookings, and Theo has a recommendation about the loyalty card. ${DECISIONS.length} things are waiting on you — ask me anything, or tap one of these.` },
  ]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Only the conversation scrolls to its newest line, never the page around the concept.
    const log = end.current?.parentElement;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages]);

  const say = (...ms: Omit<Message, "id">[]) => setMessages((all) => [...all, ...ms.map((m) => ({ ...m, id: id() }))]);
  const answer = (message: number, words: string) => setAnswered((a) => ({ ...a, [message]: words }));

  const reply = (intent: Intent): Omit<Message, "id"> => {
    switch (intent.kind) {
      case "help":
        return { from: "org", text: "You can ask how things are going, describe something you want built, ask what you are spending or who is working, add a key, or open an app to everyone. Just say it the way you would to a colleague." };
      case "status":
        return { from: "org", text: `${DECISIONS.length} things need you. The most important first:`, card: { kind: "status" } };
      case "idea": {
        const credits = researchEstimate(intent.idea);
        return { from: "org", text: "Good idea to check before building. Here is what researching it would cost — nothing is spent until you say so.", card: { kind: "estimate", idea: intent.idea, credits } };
      }
      case "money":
        return { from: "org", text: `You have ${balance} credits. This month you have used ${WORLD.spentThisMonth} of ${WORLD.monthlyLimit}.`, card: { kind: "money" } };
      case "apps":
        return { from: "org", text: `You have ${allApps().length} apps across ${WORLD.divisions.length} parts of the business.`, card: { kind: "apps" } };
      case "app": {
        const app = allApps().find((a) => a.id === intent.app);
        return app ? { from: "org", text: `${app.name}: ${app.does}`, card: { kind: "app", app } } : { from: "org", text: "I could not find that app." };
      }
      case "people":
        return { from: "org", text: "Three people are on your team. Here is what each is doing now:", card: { kind: "people" } };
      case "key":
        return { from: "org", text: "Order desk needs your card-payment key to take payments. Paste it in the locked box — it is never shown again, not even to the team.", card: { kind: "key" } };
      case "public":
        return { from: "org", text: "Only you can open an app to everyone; the team never will. This is Order desk:", card: { kind: "public" } };
    }
  };

  const send = (text: string) => {
    const words = text.trim();
    if (!words) return;
    say({ from: "you", text: words }, reply(interpret(words, APP_INDEX)));
    setDraft("");
  };

  const act = (m: Message, action: string) => {
    const c = m.card;
    if (!c) return;
    if (c.kind === "estimate" && action === "research") {
      answer(m.id, `Research started · ${c.credits} credits reserved`);
      setBalance((b) => b - c.credits);
      say({ from: "org", text: `Theo researched "${c.idea}". He read similar services, what people say they want, and whether it is something we may build.`, card: { kind: "verdict", idea: c.idea } });
    } else if (c.kind === "estimate") {
      answer(m.id, "Not now · nothing spent");
    } else if (c.kind === "verdict" && action === "build") {
      answer(m.id, "Building · 40 credits reserved");
      setBalance((b) => b - 40);
      say({ from: "org", text: "Ada is building it. I will tell you here when it is ready for you to try — usually within a day." }, { from: "org", text: "A day later: it is ready. Only you can see it until you decide who else may.", card: { kind: "built", idea: c.idea } });
    } else if (c.kind === "verdict") {
      answer(m.id, "Dropped · the research is kept");
    } else if (c.kind === "key") {
      answer(m.id, "Key saved and locked");
      say({ from: "org", text: "Saved. Order desk can take card payments from its next visit." });
    } else if (c.kind === "public") {
      answer(m.id, action === "open" ? "Open to everyone" : "Kept invite-only");
      say({ from: "org", text: action === "open" ? "Done. Anyone with the address can order now. You can close it again at any time." : "Kept invite-only." });
    } else if (c.kind === "built") {
      answer(m.id, action === "open" ? "Opened for you" : "Sent to Ada");
      say({ from: "org", text: action === "open" ? "Opened for you. (In this concept the app itself is not drawn.)" : "Tell me what to change, in your own words." });
    } else if (c.kind === "status") {
      say({ from: "you", text: action }, { from: "org", text: DECISIONS.find((d) => d.title === action)?.why ?? "" });
    }
  };

  return (
    <div className="flex h-concept flex-col">
      <div className="flex items-center gap-3 border-b bg-surface px-4 py-3">
        <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary font-display font-bold text-primary-ink">J</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display font-semibold text-ink">{WORLD.name}</p>
          <p className="text-xs text-ink-muted">Your whole business, in one conversation</p>
        </div>
        <p className="shrink-0 text-sm tabular-nums text-ink-muted" data-testid="ask-balance">
          <span className="font-semibold text-ink">{balance}</span> credits
        </p>
      </div>

      <div role="log" aria-label="Conversation" aria-live="polite" className="flex-1 space-y-4 overflow-y-auto px-4 py-5">
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.from === "you" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-xl ${m.from === "you" ? "rounded-lg rounded-br-xs bg-primary px-4 py-2.5 text-primary-ink" : "w-full"}`}>
              <p className={m.from === "you" ? "" : "text-ink"}>{m.text}</p>
              {m.card && <CardView card={m.card} done={answered[m.id]} onAct={(a) => act(m, a)} />}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>

      <div className="border-t bg-surface px-4 py-3">
        <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => send(s)} className="inline-flex min-h-touch shrink-0 items-center rounded-full border px-3 text-sm text-ink-body hover:border-primary-line hover:bg-primary-tint">
              {s}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <label className="sr-only" htmlFor="ask-box">Ask your business anything</label>
          <input id="ask-box" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask anything, or describe what you want…" className="min-h-touch min-w-0 flex-1 rounded-full border border-border-field bg-surface px-4 text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none" />
          <button type="submit" className="inline-flex min-h-touch items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-ink hover:bg-primary-hover disabled:opacity-40" disabled={!draft.trim()}>
            Send
          </button>
        </form>
      </div>
    </div>
  );
}

function CardView({ card, done, onAct }: { card: Card; done?: string; onAct: (action: string) => void }) {
  const buttons = (...bs: Array<[string, string, boolean?]>) =>
    done ? (
      <p className="mt-3 text-sm font-semibold text-success-text">✓ {done}</p>
    ) : (
      <div className="mt-3 flex flex-wrap gap-2">
        {bs.map(([action, label, primary]) => (
          <button key={action} type="button" onClick={() => onAct(action)} className={`inline-flex min-h-touch items-center rounded-full px-4 text-sm font-semibold ${primary ? "bg-primary text-primary-ink hover:bg-primary-hover" : "border text-ink hover:bg-ground"}`}>
            {label}
          </button>
        ))}
      </div>
    );
  const box = (children: ReactNode) => <div className="mt-3 rounded-md border bg-surface p-4 shadow-card">{children}</div>;

  switch (card.kind) {
    case "estimate":
      return box(
        <>
          <p className="text-xs font-semibold uppercase text-ink-muted">Before anything is spent</p>
          <p className="mt-1 font-display text-lg font-semibold text-ink">Research "{card.idea}"</p>
          <p className="mt-1 text-sm text-ink-body">About <strong className="tabular-nums">{card.credits} credits</strong>. Building, if you decide to, is priced separately afterwards.</p>
          {buttons(["research", `Research it · ${card.credits} credits`, true], ["skip", "Not now"])}
        </>,
      );
    case "verdict":
      return box(
        <>
          <p className="text-xs font-semibold uppercase text-success-text">Recommendation: build a small version</p>
          <p className="mt-1 text-sm text-ink-body">People ask for this, and the shops that offer it keep it simple. Start with the smallest useful version; building it should cost about 40 credits.</p>
          {buttons(["build", "Build it · about 40 credits", true], ["drop", "Drop it"])}
        </>,
      );
    case "built":
      return box(
        <>
          <p className="font-display text-lg font-semibold text-ink">{card.idea.charAt(0).toUpperCase() + card.idea.slice(1)}</p>
          <p className="mt-1 text-sm text-ink-muted">Only you · ready to try</p>
          {buttons(["open", "Try it", true], ["change", "Ask for a change"])}
        </>,
      );
    case "status":
      return box(
        <ul className="divide-y">
          {DECISIONS.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => onAct(d.title)} className="flex min-h-touch w-full flex-col items-start py-2 text-left hover:text-primary-link">
                <span className="text-xs text-ink-muted">{d.where}</span>
                <span className="font-medium text-ink">{d.title}</span>
              </button>
            </li>
          ))}
        </ul>,
      );
    case "apps":
      return box(
        <ul className="space-y-2">
          {allApps().map((a) => (
            <li key={a.id} className="flex items-center gap-3">
              <StateDot state={a.state} />
              <span className="min-w-0 flex-1"><span className="font-medium text-ink">{a.name}</span> <span className="text-sm text-ink-muted">· {a.division}</span></span>
              <span className="text-xs text-ink-muted">{STATE_WORDS[a.state]}</span>
            </li>
          ))}
        </ul>,
      );
    case "app":
      return box(
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-ink-muted">Now</dt><dd className="font-medium text-ink">{STATE_WORDS[card.app.state]}</dd></div>
          <div><dt className="text-ink-muted">Who can open it</dt><dd className="font-medium text-ink">{AUDIENCE_WORDS[card.app.audience]}</dd></div>
          <div><dt className="text-ink-muted">Visits today</dt><dd className="font-medium tabular-nums text-ink">{card.app.visitsToday}</dd></div>
          <div><dt className="text-ink-muted">This month</dt><dd className="font-medium tabular-nums text-ink">{card.app.creditsThisMonth} credits</dd></div>
        </dl>,
      );
    case "money":
      return box(
        <div className="space-y-3">
          {WORLD.divisions.map((d) => (
            <div key={d.id}>
              <p className="flex justify-between text-sm"><span className="font-medium text-ink">{d.name}</span><span className="tabular-nums text-ink-muted">{d.spent} of {d.limit}</span></p>
              <div className="mt-1"><Meter value={used(d.spent, d.limit)} label={`${d.name}: ${used(d.spent, d.limit)}% of this month's limit used`} /></div>
            </div>
          ))}
        </div>,
      );
    case "people":
      return box(
        <ul className="space-y-3">
          {WORLD.divisions.flatMap((d) => d.people.map((p) => ({ ...p, division: d.name }))).map((p) => (
            <li key={p.name} className="flex gap-3">
              <Initial name={p.name} />
              <span className="min-w-0"><span className="font-medium text-ink">{p.name}</span> <span className="text-sm text-ink-muted">· {p.division}</span><span className="block text-sm text-ink-body">{p.doing}</span></span>
            </li>
          ))}
          <li className="text-sm text-ink-muted">Latest: {HAPPENINGS[0]?.who} {HAPPENINGS[0]?.what}, {HAPPENINGS[0]?.when}.</li>
        </ul>,
      );
    case "key":
      return box(<KeyBox done={done} onSave={() => onAct("save")} />);
    case "public":
      return box(
        <>
          <p className="font-medium text-ink">Order desk · today: people you invite</p>
          <p className="mt-1 text-sm text-ink-body">Opening it lets anyone with the address order. You can close it again at any time.</p>
          {buttons(["open", "Open to everyone", true], ["keep", "Keep it invite-only"])}
        </>,
      );
  }
}

function KeyBox({ done, onSave }: { done?: string; onSave: () => void }) {
  const [value, setValue] = useState("");
  if (done) return <p className="text-sm font-semibold text-success-text">✓ {done}</p>;
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSave();
      }}
    >
      <label className="sr-only" htmlFor="ask-key">Card-payment key</label>
      <input id="ask-key" type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Paste the key" className="min-h-touch min-w-0 flex-1 rounded-full border border-border-field px-4 text-ink focus:border-primary focus:outline-none" />
      <button type="submit" disabled={!value.trim()} className="inline-flex min-h-touch items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-ink disabled:opacity-40">
        Lock it away
      </button>
    </form>
  );
}
