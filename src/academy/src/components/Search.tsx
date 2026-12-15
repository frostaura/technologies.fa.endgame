import { useEffect, useId, useMemo, useRef, useState } from "react";
import { namedBy, searchFlows } from "../lib/data.ts";
import { go, href } from "../lib/router.ts";
import { snippet } from "../lib/snippet.ts";
import { useProgress, stateOf } from "../lib/progress.ts";
import { LevelBadge, ProgressWord } from "./Chips.tsx";
import { highlight } from "./highlight.tsx";
import { Inline } from "./Inline.tsx";
import { ui } from "./ui.ts";

/**
 * Instant search over titles, steps, on-screen labels, refusal messages and flow ids. `/` focuses
 * it from anywhere; arrows move through the results; Enter opens the row the learner moved to, or the
 * one flow the query names beyond doubt — its exact id, its title word for word, or a sentence only its
 * screen shows (a refusal pasted from the console, `namedBy`) — and otherwise the results page for what
 * was typed (round eight, academy 11: Enter after a few words jumped into the first lesson). The row
 * marked as chosen is always the one Enter opens: none until the learner picks one or the query names
 * one, so the first arrow down picks the first row. Escape closes. `inline` sets the
 * results in the page's flow rather than over it (the phone's menu sheet, where there is no room to
 * drop a list over anything); `initial` is the query already shown (the results page); `onChoose` is
 * told when a result is opened.
 */
export function Search({ scope = "client", autoFocus = false, inline = false, initial = "", onChoose }: { scope?: "client" | "operator"; autoFocus?: boolean; wide?: boolean; inline?: boolean; initial?: string; onChoose?: () => void }) {
  const progress = useProgress();
  // On the results page the box carries the query it shows, ready to refine.
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Whether the learner has picked a row (arrows, the pointer) since typing: only then does Enter open it.
  const [picked, setPicked] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  /** The close a blur schedules (so a click on a row lands first), cancelled if focus comes back before it runs. */
  const closing = useRef<number | undefined>(undefined);
  const listId = useId();
  const shown = inline ? 8 : 6;
  // Every match, so the way to the full list can say how many there are; the panel shows the first few.
  const all = useMemo(() => (q.trim().length >= 2 ? searchFlows(q, scope, 400) : []), [q, scope]);
  const hits = useMemo(() => all.slice(0, shown), [all, shown]);
  // The flow the query names beyond doubt (its id or an alias, its title, a sentence only it shows), if any.
  const named = useMemo(() => {
    const typed = q.trim().toUpperCase();
    const byCode = all.find((h) => h.flow.id === typed || h.flow.aliases.includes(typed))?.flow;
    return byCode ?? (q.trim().length >= 2 ? namedBy(q, scope) : undefined);
  }, [all, q, scope]);
  // The row Enter opens, and so the one marked: the picked row, else the named flow's, else none.
  const target = picked ? active : named ? hits.findIndex((h) => h.flow.id === named.id) : -1;

  useEffect(() => {
    // In the sheet, the header's own box already answers "/".
    if (inline) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        input.current?.focus();
        // Whatever the box still holds is selected, so typing replaces it rather than running on from it.
        input.current?.select();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inline]);

  useEffect(() => {
    // The header's box starts empty on every page: a query belongs to the results page that shows it,
    // never left behind in the header once the learner has moved on.
    if (inline || initial) return;
    const clear = () => {
      setQ("");
      setActive(-1);
      setPicked(false);
      setOpen(false);
    };
    window.addEventListener("hashchange", clear);
    return () => window.removeEventListener("hashchange", clear);
  }, [inline, initial]);

  /** Enter: the row picked, else the flow the query names beyond doubt, else the results page. */
  const enter = () => {
    if (picked) openFlow(hits[active]?.flow.id);
    else openFlow(named?.id);
  };

  const openFlow = (id: string | undefined) => {
    setOpen(false);
    input.current?.blur();
    onChoose?.();
    if (id) {
      setQ("");
      go(`/flow/${id}`);
    } else if (q.trim()) go(`/search?q=${encodeURIComponent(q.trim())}${scope === "operator" ? "&scope=operator" : ""}`);
  };

  return (
    <div className="relative w-full">
      <label htmlFor={`${listId}-input`} className="sr-only">Search the academy</label>
      <div className="flex items-center gap-2 rounded-full border bg-surface px-4 shadow-toggle focus-within:border-primary focus-within:ring-2 focus-within:ring-primary-tint">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-ink-muted"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        <input
          id={`${listId}-input`}
          ref={input}
          autoFocus={autoFocus}
          data-autofocus={autoFocus || undefined}
          type="search"
          role="combobox"
          aria-expanded={open && hits.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && hits[target] ? `${listId}-${target}` : undefined}
          placeholder="Search flows"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(-1);
            setPicked(false);
            setOpen(true);
          }}
          onFocus={() => {
            // Back in the box before an earlier blur's close ran (a result opened, then the box used again within
            // 150 ms): that close is cancelled, or it shuts the list just opened under the learner's typing.
            window.clearTimeout(closing.current);
            setOpen(true);
          }}
          onBlur={() => {
            if (!inline) closing.current = window.setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              // From the row already marked (none, or the named flow's), one row on.
              setActive(Math.min(target + 1, Math.max(hits.length - 1, 0)));
              setPicked(true);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive(Math.max(target - 1, 0));
              setPicked(true);
            } else if (e.key === "Enter") {
              e.preventDefault();
              enter();
            } else if (e.key === "Escape") {
              setOpen(false);
              input.current?.blur();
            }
          }}
          className="min-h-touch w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
        />
        {/* The "/" shortcut is for a keyboard and a mouse on a wide screen: never on a phone or tablet, never in the menu sheet. */}
        {!inline && <kbd className="hidden rounded-xxs border px-1.5 font-mono text-xs text-ink-muted lg:mouse:block" aria-hidden="true">/</kbd>}
      </div>
      {inline && q.trim().length < 2 && (
        // The search sheet before anything is typed: how the box is used, and searches that find something, one tap each.
        <div className="mt-4" data-testid="search-try">
          <p className="text-sm text-ink-muted">Type a flow id, a word from a screen, or a message you saw.</p>
          <p className="mt-4 text-xs font-medium text-ink-muted">Try</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {TRY[scope].map((t) => (
              <li key={t}>
                <button
                  type="button"
                  onClick={() => {
                    setQ(t);
                    setActive(-1);
                    setPicked(false);
                    input.current?.focus();
                  }}
                  className="inline-flex min-h-touch items-center whitespace-nowrap rounded-full border bg-surface px-3.5 text-sm font-medium text-ink-body hover:border-primary-line hover:bg-primary-tint hover:text-primary-link"
                >
                  {t}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(open || inline) && q.trim().length >= 2 && (
        // Over the page, the panel is wider than the box (about 600 px, never wider than the window), held to the box's right edge.
        <div className={inline ? "mt-3 overflow-hidden rounded-md border bg-surface" : "absolute right-0 top-full z-40 mt-2 w-search-panel overflow-hidden rounded-md border bg-surface shadow-raised"}>
          {hits.length ? (
            <ul id={listId} role="listbox" aria-label="Matching flows" className="py-1">
              {hits.map((h, i) => (
                <li key={h.flow.id} id={`${listId}-${i}`} role="option" aria-selected={i === target}>
                  <a
                    href={href(`/flow/${h.flow.id}`)}
                    tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setOpen(false);
                      onChoose?.();
                    }}
                    onMouseEnter={() => {
                      setActive(i);
                      setPicked(true);
                    }}
                    className={`flex min-h-touch items-start gap-3 px-4 py-3 ${i === target ? "bg-ground" : ""}`}
                  >
                    {/* The id in a fixed column; the title on up to two lines with the words searched for marked; the line it matched; then its path and, once begun, how far. */}
                    <span className={`${ui.id} mt-0.5 w-16 shrink-0 text-xs leading-5`}>{h.flow.id}</span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm font-medium leading-5 text-ink">{highlight(h.flow.title, h.terms)}</span>
                      <span className="mt-0.5 line-clamp-1 text-xs text-ink-muted"><Inline text={snippet(h.flow, h.terms)} plainIds mark={h.terms} /></span>
                      <span className="mt-1.5 flex items-center gap-2"><LevelBadge level={h.flow.level} /><ProgressWord state={stateOf(progress, h.flow.id)} /></span>
                    </span>
                  </a>
                </li>
              ))}
              <li role="presentation" className="border-t">
                {/* The way to the full list: a row as wide as the panel, with how many there are. */}
                <a href={href(`/search?q=${encodeURIComponent(q.trim())}${scope === "operator" ? "&scope=operator" : ""}`)} onMouseDown={(e) => e.preventDefault()} onClick={() => onChoose?.()} className="group flex min-h-touch items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-primary-link hover:bg-ground" data-testid="search-all">
                  <span className="min-w-0 truncate">{all.length > hits.length ? `See all ${all.length} results for “${q.trim()}”` : `Open the results page for “${q.trim()}”`}</span>
                  <span aria-hidden="true" className="shrink-0 transition-transform group-hover:translate-x-0.5">→</span>
                </a>
              </li>
            </ul>
          ) : (
            <NoMatch query={q.trim()} scope={scope} onChoose={() => {
              setOpen(false);
              onChoose?.();
            }} />
          )}
        </div>
      )}
    </div>
  );
}

/** Searches that find something, offered when a query finds nothing: one tap shows how the box is used. */
const TRY: Record<"client" | "operator", string[]> = {
  client: ["passkey", "invite someone", "Research this idea", "ID-02"],
  operator: ["God mode", "suspend", "backup", "top up"],
};

/**
 * What a search that finds nothing says, wherever it is shown — the panel under the header's box,
 * the phone's search sheet and the results page — so all three read alike: what was not found,
 * what to try, a few searches that do find something, and the way to browse instead.
 */
export function NoMatch({ query, scope = "client", onChoose, className = "px-5 py-5" }: { query: string; scope?: "client" | "operator"; onChoose?: () => void; className?: string }) {
  const browse = scope === "operator" ? "/operator/browse" : "/browse";
  const tail = scope === "operator" ? "&scope=operator" : "";
  return (
    <div className={className} data-testid="no-match">
      <p className="font-medium text-ink">No flow mentions “{query}”</p>
      <p className="mt-1 text-sm text-ink-muted">Try a word from the screen, a message you saw, or a flow id.</p>
      <p className="mt-4 text-xs font-medium text-ink-muted">For example</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {TRY[scope].map((t) => (
          <li key={t}>
            <a href={href(`/search?q=${encodeURIComponent(t)}${tail}`)} onMouseDown={(e) => e.preventDefault()} onClick={() => onChoose?.()} className="inline-flex min-h-touch items-center whitespace-nowrap rounded-full border bg-surface px-3.5 text-sm font-medium text-ink-body hover:border-primary-line hover:bg-primary-tint hover:text-primary-link sm:min-h-9 touch:min-h-touch">
              {t}
            </a>
          </li>
        ))}
      </ul>
      <a href={href(browse)} onMouseDown={(e) => e.preventDefault()} onClick={() => onChoose?.()} className={`mt-4 inline-flex min-h-touch items-center text-sm ${ui.textLink}`}>
        {scope === "operator" ? "Browse the handbook instead" : "Browse every flow instead"}
      </a>
    </div>
  );
}
