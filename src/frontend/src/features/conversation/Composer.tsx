import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { ArrowUp, AtSign, LayoutGrid, Lightbulb, Paperclip, RotateCcw, SearchX, SlidersHorizontal, Square, SquareSlash, TriangleAlert, UserPlus, Wrench, X } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Icon } from "@/components/Icon";
import { navigate, paths } from "@/lib/router";
import { layout } from "@/lib/tokens";
import { cn } from "@/lib/utils";
import type { ViewState } from "@/lib/queryState";
import type { ConversationCapabilities, ConversationEstimate, MessageNarrowing } from "@/store/types";
import { messageCostLine, messageCostShort } from "../home/conversationModel";
import { DraftChips } from "./AttachmentChips";
import { CanUse } from "./CanUse";
import type { Target } from "./scopeModel";
import type { DraftFiles } from "./useDraftFiles";

/** The actions "/" offers, each a real thing a conversation does at this level (`capabilities.actions`), or a page that does it. */
interface Action {
  key: string;
  label: string;
  hint: string;
  icon: ReactNode;
  /** Words put in the box to start the request; the conversation asks before it acts. */
  lead?: string;
  href?: string;
}

const ACTION_ICON = "size-4 text-primary";

function actionsFor(caps: ConversationCapabilities | null, scope: string, appName: string | null): Action[] {
  const out: Action[] = [];
  for (const a of caps?.actions ?? []) {
    if (a === "start_idea")
      out.push({ key: a, label: "Start an idea", icon: <Lightbulb aria-hidden className={ACTION_ICON} />, hint: "Research a new idea here: who already does it, what they leave undone, whether people would pay. It asks you before it starts.", lead: "Start researching this idea: " });
    if (a === "change_app")
      out.push({ key: a, label: appName ? `Change ${appName}` : "Change an app", icon: <Wrench aria-hidden className={ACTION_ICON} />, hint: "Describe the change: it is planned, built in a preview and checked, then published. It asks you first.", lead: appName ? `Change ${appName}: ` : "Change the app " });
    if (a === "try_again")
      out.push({ key: a, label: "Try stopped work again", icon: <RotateCcw aria-hidden className={ACTION_ICON} />, hint: "Carry on work that stopped, from where it stopped, keeping what was built. It asks you first.", lead: "Try the stopped work again: " });
    if (a === "adjust_setting")
      out.push({ key: a, label: "Change a setting", icon: <SlidersHorizontal aria-hidden className={ACTION_ICON} />, hint: "How an app sleeps, or what the workforce may do without asking. It asks you first.", lead: "Change a setting: " });
  }
  out.push({ key: "hire", label: "Propose a hire", icon: <UserPlus aria-hidden className={ACTION_ICON} />, hint: "Opens Hiring for this level, to propose someone for work that keeps coming back.", href: paths.hires(scope) });
  return out;
}

/** A menu, and whether a tool opened it (the Actions button puts nothing in the box: conversation 42). */
type Menu = { kind: "slash"; filter: string; tool?: boolean } | { kind: "mention"; filter: string; start: number } | null;

function menuAt(text: string, caret: number): Menu {
  if (/^\/[^\s]*$/.test(text)) return { kind: "slash", filter: text.slice(1).toLowerCase() };
  const before = text.slice(0, caret);
  const m = /(^|\s)@([^\s@]*)$/.exec(before);
  if (m) return { kind: "mention", filter: (m[2] ?? "").toLowerCase(), start: before.length - (m[2] ?? "").length - 1 };
  return null;
}

export interface ComposerProps {
  name: string;
  scope: string;
  inputId: string;
  draft: string;
  onDraft: (text: string) => void;
  files: DraftFiles;
  caps: ViewState<ConversationCapabilities>;
  estimate: ViewState<ConversationEstimate>;
  narrow: MessageNarrowing;
  onNarrow: (n: MessageNarrowing) => void;
  targets: Target[];
  /** "@" chose someone or an app: the message goes to them on send (conversation #24). Null where nobody is beneath. */
  onMention: ((t: Target) => void) | null;
  /** Who the message goes to, while its "@Name" is in the words: said above the box. */
  sendingTo: { label: string; kind: "employee" | "app"; seed: string } | null;
  onUnmention: () => void;
  appName: string | null;
  /** The reply being written now, which Stop cancels. */
  live: boolean;
  onStop: () => void;
  onSend: () => void;
  inSheet: boolean;
  /** Full width: no gutter of its own, so its edges are the thread's (conversation 3). */
  flush?: boolean;
}

/** The width from which the composer's tools are named under their icons (a phone at 375 included); narrower, icons with their names in a tooltip. */
const LABELLED_FROM = 340;
/** The width from which files waiting to go sit two across: narrower (a phone), one across, so a name keeps its words (conversation 16). */
const TWO_ACROSS_FROM = 420;
/** The window height below which the tools are never named under their icons (`short:`). */
const SHORT_FROM = 500;

/**
 * The composer (ARCH-012): the box, the files going with it, and one toolbar that never changes form while someone
 * types or a reply is written — named tools wherever the pane is wide enough, icons with tooltips where it is not.
 * Send turns into Stop in the same place while a reply is being written and the box is empty. "/" and "@" open
 * menus anchored above it with the thread dimmed behind; on a phone or a tablet they and "What it can use here"
 * are sheets the full width of the conversation. Escape closes only the topmost of them. The cost of a message is
 * one short line, the full sentence in its tooltip.
 */
export function Composer(p: ComposerProps) {
  const box = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [active, setActive] = useState(0);
  const [panel, setPanel] = useState(false);
  const [triedEarly, setTriedEarly] = useState(false);
  const [labelled, setLabelled] = useState(true);
  const inUse = useInUse(form);
  const [width, setWidth] = useState(LABELLED_FROM);
  // The draft as it was before a tool put "/" or "@" in it: closed without a choice, the draft goes back to it (conversation 19).
  const before = useRef<string | null>(null);
  const listId = useId();
  const caps = p.caps.kind === "loaded" ? p.caps.data : null;
  const limits = caps?.attachments ?? null;

  // The box grows with what is typed, up to about eight lines or 40% of the pane, whichever is less (less still in a
  // phone's sheet), always a whole number of lines; then it scrolls inside itself, its top edge fading while words are
  // above it — so it never grows over the thread or shows a line sliced in half (conversation #27).
  const [above, setAbove] = useState(false);
  const [paneHigh, setPaneHigh] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    const cap = boxCap(el, paneHigh || paneHeight(el));
    el.style.height = `${Math.min(el.scrollHeight, cap)}px`;
    setAbove(el.scrollTop > 1);
  }, [p.draft, paneHigh]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const scrolled = () => setAbove(el.scrollTop > 1);
    const resized = () => setPaneHigh(paneHeight(el));
    el.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("resize", resized);
    return () => {
      el.removeEventListener("scroll", scrolled);
      window.removeEventListener("resize", resized);
    };
  }, []);

  // One toolbar form for the pane's width, decided by the width alone — never by what is typed.
  useLayoutEffect(() => {
    const el = form.current;
    if (!el) return;
    // A phone on its side has no height for names under the icons: there the tools are icons, as on a narrow pane.
    const measure = (w: number) => {
      setWidth(w);
      setLabelled(w >= LABELLED_FROM && (typeof window === "undefined" || window.innerHeight >= SHORT_FROM));
    };
    measure(el.getBoundingClientRect().width || LABELLED_FROM);
    if (typeof ResizeObserver === "undefined") return;
    // The pane's width, edge to edge (its border box), not what is left inside the form's padding.
    const watch = new ResizeObserver(() => measure(el.getBoundingClientRect().width));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const actions = useMemo(() => actionsFor(caps, p.scope, p.appName), [caps, p.scope, p.appName]);
  const items: { key: string; label: string; detail: string; icon: ReactNode; choose: () => void }[] = useMemo(() => {
    if (!menu) return [];
    if (menu.kind === "slash")
      return actions
        .filter((a) => a.label.toLowerCase().includes(menu.filter))
        .map((a) => ({
          key: a.key,
          label: a.label,
          detail: a.hint,
          icon: a.icon,
          choose: () => {
            before.current = null;
            setMenu(null);
            if (a.href) {
              p.onDraft("");
              navigate(a.href);
              return;
            }
            // Opened from its button, the menu left the words in the box alone: the action's lead goes before them.
            p.onDraft(menu.tool ? `${a.lead ?? ""}${p.draft.trimStart()}` : (a.lead ?? ""));
            requestAnimationFrame(() => box.current?.focus());
          },
        }));
    if (!p.onMention) return [];
    return p.targets
      .filter((t) => t.label.toLowerCase().includes(menu.filter))
      .slice(0, 8)
      .map((t) => ({
        key: t.key,
        label: t.label,
        // A role that only repeats the name says nothing: the kind of thing it is says more.
        detail: t.detail.toLowerCase() === t.label.toLowerCase() ? (t.kind === "employee" ? "Employee" : "App") : t.detail,
        icon: t.kind === "employee" ? <Avatar name={t.label} seed={t.employeeId} size="xs" /> : <Icon name="app" tinted className="size-4" />,
        choose: () => {
          before.current = null;
          setMenu(null);
          // The name stays in the words where it was typed ("Please ask @Kasper "), and the message goes to them on send —
          // the page and the pane stay where they are until then (conversation #24).
          const head = p.draft.slice(0, menu.start);
          const tail = p.draft.slice(menu.start + 1 + menu.filter.length).replace(/^\s+/, "");
          const named = `${head}@${t.label} `;
          p.onDraft(`${named}${tail}`);
          p.onMention?.(t);
          requestAnimationFrame(() => {
            box.current?.focus();
            box.current?.setSelectionRange(named.length, named.length);
          });
        },
      }));
  }, [menu, actions, p]);

  // A menu stays open with "nothing matches" rather than vanishing under the person's typing.
  const open = menu !== null && (menu.kind === "slash" || !!p.onMention);
  const highlighted = open && items.length > 0 ? Math.min(active, items.length - 1) : 0;

  const onChange = (text: string, caret: number) => {
    p.onDraft(text);
    const next = menuAt(text, caret);
    setMenu(next);
    if (!next) before.current = null;
    setActive(0);
    if (!p.files.uploading) setTriedEarly(false);
  };

  /** A menu a tool opened, closed without a choice: the "/" or "@" the tool put in the box comes out again. */
  const dismissMenu = () => {
    setMenu(null);
    if (before.current !== null) p.onDraft(before.current);
    before.current = null;
  };

  /** A tool that opens a menu by putting its character in the box: what was there before is kept to go back to. */
  const openWith = (text: string) => {
    const was = p.draft;
    onChange(text, text.length);
    before.current = was;
    box.current?.focus();
  };
  // The latest of it, for the listener below that outlives a render.
  const dismissRef = useRef(dismissMenu);
  useEffect(() => {
    dismissRef.current = dismissMenu;
  });

  const imagesRefused = !!(p.files.images && caps && !caps.attachments.images);
  const blocked = p.files.uploading ? "It sends as soon as the files are added…" : imagesRefused ? imageRefusal(caps, p.name) : null;
  // A "/" or "@" a tool put in the box while its menu is open is not a message: Send stays off (conversation 18).
  const typed = !open || !menu ? p.draft : menu.kind === "slash" ? (menu.tool ? p.draft : "") : `${p.draft.slice(0, menu.start)}${p.draft.slice(menu.start + 1 + menu.filter.length)}`;
  const empty = typed.trim().length === 0 && p.files.ready.length === 0;
  const canSend = !empty && !blocked && p.estimate.kind !== "loading";
  // Off, Send says why, as every disabled control does: its tooltip names what it waits for.
  const sendWhy = canSend ? undefined : empty ? "Type a message first" : blocked ?? "Working out what it costs first";
  // While a reply is being written and nothing new is typed, the send button is the stop button, in the same place.
  const stopping = p.live && empty;
  // Something typed or attached and Send still off: its reason is said under the box in a quiet line, as well as in its
  // tooltip (assumption 60) — never on an empty composer, and only once the wait has lasted a moment, so a cost read in a
  // blink never flickers a line in and out.
  const something = typed.trim().length > 0 || p.files.files.some((f) => f.state !== "failed");
  const waitWhy = useLasting(!canSend && !stopping && something && !imagesRefused ? (blocked ?? (p.estimate.kind === "loading" ? "Working out what it costs first" : null)) : null, 400);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    // Sent while the files are still being added: held, said so, and sent the moment they are — Enter is never
    // swallowed in silence (conversation 35).
    // So is one sent while its cost is still being read (the pane just opened): never swallowed, sent once it is known.
    if ((p.files.uploading || p.estimate.kind === "loading") && !empty && !imagesRefused) {
      setTriedEarly(true);
      return;
    }
    if (!canSend) return;
    setTriedEarly(false);
    setMenu(null);
    setPanel(false);
    p.onSend();
  };

  // A send held for the files goes as soon as they are added (conversation 35).
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });
  const held = triedEarly && !p.files.uploading && canSend;
  useEffect(() => {
    if (held) submitRef.current();
  }, [held]);

  /** Escape closes the topmost layer only: a menu, else the panel; never the sheet the conversation is in. */
  const onFormKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== "Escape") return;
    if (open) {
      e.preventDefault();
      e.stopPropagation();
      dismissMenu();
      box.current?.focus();
    } else if (panel) {
      e.preventDefault();
      e.stopPropagation();
      setPanel(false);
      box.current?.focus();
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open && items.length > 0) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setActive((a) => (a + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        items[highlighted]?.choose();
        return;
      }
    }
    // Enter sends; Shift+Enter is a new line; a word still being composed (an input method) is never sent.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = [...e.clipboardData.files];
    if (pasted.length === 0) return;
    e.preventDefault();
    p.files.add(pasted);
  };

  // A narrowing is for one message: said beside the box while it is on.
  const narrowed = [p.narrow.noWebSearch && { key: "noWebSearch" as const, label: "No web search" }, p.narrow.answerOnly && { key: "answerOnly" as const, label: "Answer only" }].filter(Boolean) as { key: keyof MessageNarrowing; label: string }[];

  // The panel closes when focus and pointer leave the composer entirely (a press on the thread behind it).
  useEffect(() => {
    if (!open && !panel) return;
    const away = (e: PointerEvent) => {
      if (form.current && e.target instanceof Node && !form.current.contains(e.target)) {
        dismissRef.current();
        setPanel(false);
      }
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, panel]);

  const layer = open || (panel && !!caps);
  // A menu or the panel never rises past the thread's top into the pane's header (conversation 33): its height is
  // capped at the room between the thread's top and the composer, as well as by its own token.
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = form.current;
    const thread = el?.closest("section")?.querySelector("[data-thread]");
    if (!layer || !el || !thread || p.inSheet) return;
    const measure = () => setRoom(Math.max(160, Math.floor(el.getBoundingClientRect().top - thread.getBoundingClientRect().top - 8)));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [layer, p.inSheet]);
  const sheetLike = p.inSheet;
  const costShort = p.estimate.kind === "loaded" ? messageCostShort(p.estimate.data.credits, p.estimate.data.ceiling) : null;
  const costFull = p.estimate.kind === "loaded" ? messageCostLine(p.estimate.data.credits, p.estimate.data.ceiling) : null;
  const filesCounted = p.estimate.kind === "loaded" && p.files.ready.length > 0;

  return (
    <form ref={form} onSubmit={submit} onKeyDown={onFormKeyDown} className={cn("group/composer relative flex shrink-0 flex-col gap-1.5 pb-3 pt-2", p.flush ? "px-0" : "px-4")} data-composer="">
      {layer && (
        <div
          className={cn(
            // Opaque, its own shadow and edge say it is above the thread: nothing behind it is dimmed or shows through (conversation 34, 35).
            // Docked, 8 px off the composer; a phone's or a tablet's sheet sits flush on it, so no thread shows between (conversation 33).
            "absolute bottom-full z-30 flex flex-col border bg-surface shadow-raised",
            sheetLike ? "mb-0" : "mb-2",
            // Clipped, never a scroll box itself: focusing a switch inside must scroll only the list (TALK-20).
            panel && !open ? "overflow-clip" : "overflow-y-auto",
            // On a phone or a tablet: a sheet the conversation's width, rising from the composer.
            sheetLike ? "inset-x-0 max-h-sheet-menu rounded-t-lg p-2 pb-3" : cn("max-h-popover rounded-md p-1.5", p.flush ? "inset-x-0" : "inset-x-4"),
          )}
          data-composer-popover={panel && !open ? "can-use" : menu?.kind}
          style={room !== null && !sheetLike ? { maxHeight: `min(${room}px, ${layout.height.popover})` } : undefined}
        >
          {panel && !open && caps ? (
            <div className="flex min-h-0 flex-col">
              <div className="flex shrink-0 items-center justify-between bg-surface px-2.5 pt-1">
                <h3 className="font-sans text-sm font-semibold text-ink">What {p.name} can use here</h3>
                <button type="button" onClick={() => setPanel(false)} aria-label="Close" className="flex min-h-touch min-w-touch items-center justify-center rounded-xs text-ink-muted hover:bg-ground hover:text-ink">
                  <X aria-hidden className="size-4" />
                </button>
              </div>
              <PanelBody>
                <CanUse caps={caps} who={p.name} narrow={p.narrow} onNarrow={p.onNarrow} scope={p.scope} />
              </PanelBody>
            </div>
          ) : (
            <ul role="listbox" id={listId} aria-label={menu?.kind === "slash" ? "Actions" : "Send it to"} className="flex flex-col">
              <li role="presentation" className="px-2.5 pb-1 pt-1.5 text-eyebrow font-semibold uppercase text-ink-muted">
                {menu?.kind === "slash" ? "Actions here" : "Send it to"}
              </li>
              {items.length === 0 && (
                <li role="presentation" data-nothing-matches="" className="flex items-center gap-2.5 px-2.5 py-2.5 text-sm text-ink-muted">
                  <SearchX aria-hidden className="size-4 shrink-0" />
                  {menu?.kind === "slash" ? "No action here matches that." : "Nobody and no app here matches that."}
                </li>
              )}
              {items.map((item, i) => (
                <li
                  key={item.key}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === highlighted}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={item.choose}
                  onMouseEnter={() => setActive(i)}
                  className={cn("flex min-h-touch cursor-pointer items-start gap-3 rounded-xs px-2.5 py-2", i === highlighted && "bg-primary-tint")}
                >
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-xs bg-ground">{item.icon}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-ink">{item.label}</span>
                    <span className="line-clamp-2 text-xs text-ink-muted">{item.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className={cn("flex flex-col rounded-md border border-border-strong bg-surface shadow-card transition-colors focus-within:border-primary motion-reduce:transition-none", imagesRefused && "border-attention-line")}>
        {p.sendingTo && (
          // Who the message goes to, said before it is sent: the page stays put, and the pane follows the message there (conversation #24).
          <p data-sending-to="" className="flex min-w-0 items-center gap-2 border-b px-4 py-1.5 text-xs text-ink-muted">
            <span className="shrink-0">Sending to</span>
            <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-primary-tint py-0.5 pl-1 pr-0.5 font-semibold text-primary-hover">
              {p.sendingTo.kind === "employee" ? <Avatar name={p.sendingTo.label} seed={p.sendingTo.seed} size="xs" /> : <Icon name="app" tinted className="size-4" />}
              <span className="min-w-0 truncate">{p.sendingTo.label}</span>
              <button type="button" onClick={p.onUnmention} aria-label={`Don’t send it to ${p.sendingTo.label}`} title={`Don’t send it to ${p.sendingTo.label}`} className="-my-2 flex min-h-touch min-w-8 items-center justify-center rounded-full hover:text-ink">
                <X aria-hidden className="size-3.5" />
              </button>
            </span>
            <span className="hidden min-w-0 truncate sm:inline">in their own conversation</span>
          </p>
        )}
        <DraftChips files={p.files.files} onRemove={p.files.remove} imagesRefused={imagesRefused} columns={width >= TWO_ACROSS_FROM ? 2 : 1} />
        <label htmlFor={p.inputId} className="sr-only">
          Message {p.name}
        </label>
        {/* A phone on its side: the box and its tools on one row, so the thread keeps the height (conversation 10). */}
        <div className="flex flex-col short:flex-row short:items-end">
        {/* The box's own padding stays put while its words scroll: no line is sliced by the edge or sits on the tools (conversation 36).
            Worked by touch, the box itself is a thumb's height, so the padding above and below it moves into it and the composer keeps its height. */}
        <div className="flex min-w-0 px-4 pb-1.5 pt-3 short:flex-1 short:pb-3 touch:pb-0 touch:pt-1.5 short:touch:pb-1.5">
        <textarea
          ref={box}
          id={p.inputId}
          rows={1}
          value={p.draft}
          onChange={(e) => onChange(e.target.value, e.target.selectionStart)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => dismissMenu()}
          placeholder="Ask, or tell it what to change"
          autoComplete="off"
          enterKeyHint="send"
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && items.length > 0 ? `${listId}-${highlighted}` : undefined}
          aria-describedby={`${p.inputId}-cost`}
          data-scrolled={above || undefined}
          className={cn("block min-h-8 w-full min-w-0 resize-none touch:min-h-touch bg-transparent p-0 text-ink outline-none placeholder:text-ink-muted focus-visible:ring-0 focus-visible:ring-offset-0", p.inSheet ? "max-h-composer-sheet" : "max-h-composer", above && "fade-t")}
        />
        </div>
        {/* In a phone's sheet the tools start a little further in, under the box's words, so the cost line's ring has its
            corner clear of "Attach" for the academy's number (academy allow-list, round nine). */}
        <div className={cn("flex items-center gap-0.5 pb-2 short:shrink-0 short:pb-1.5", p.inSheet ? "pl-3 pr-2" : "px-2")}>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            accept={limits?.extensions.join(",")}
            onChange={(e) => {
              p.files.add([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <ToolButton label="Attach files" text="Attach" showText={labelled} onClick={() => fileInput.current?.click()} off={!caps || !limits ? READING : null}>
            <Paperclip aria-hidden className="size-5 shrink-0" />
          </ToolButton>
          <ToolButton
            label="What it can use here"
            text="Can use"
            showText={labelled}
            onClick={() => {
              setMenu(null);
              setPanel((v) => !v);
            }}
            pressed={panel}
            off={!caps ? READING : null}
          >
            <LayoutGrid aria-hidden className="size-5 shrink-0" />
          </ToolButton>
          <ToolButton
            label="Actions"
            text="Actions"
            showText={labelled}
            onClick={() => {
              if (open && menu?.kind === "slash") {
                dismissMenu();
                return;
              }
              // The menu opens over the box; no "/" is typed into the words (conversation 42).
              before.current = null;
              setPanel(false);
              setMenu({ kind: "slash", filter: "", tool: true });
              setActive(0);
              box.current?.focus();
            }} pressed={open && menu?.kind === "slash"} off={!caps ? READING : actions.length === 0 ? `there is nothing to start in ${p.name}` : null}>
            <SquareSlash aria-hidden className="size-5 shrink-0" />
          </ToolButton>
          {/* In every composer, so the toolbar never changes between pages: off where there is nobody beneath to send it to (real-stack 17). */}
          {(
            <ToolButton
              label="Mention someone"
              text="Mention"
              showText={labelled}
              onClick={() => {
                if (open && menu?.kind === "mention") {
                  dismissMenu();
                  return;
                }
                openWith(p.draft && !/\s$/.test(p.draft) ? `${p.draft} @` : `${p.draft}@`);
              }}
              pressed={open && menu?.kind === "mention"}
              // The four tools are on or off together while what can be used here is read (conversation 25).
              off={!caps ? READING : !p.onMention || p.targets.length === 0 ? `no one works in ${p.name} to mention` : null}
            >
              <AtSign aria-hidden className="size-5 shrink-0" />
            </ToolButton>
          )}
          <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden short:flex-none">
            {narrowed.map((n) => (
              <button
                key={n.key}
                type="button"
                aria-label={`Turn off ${n.label.toLowerCase()}`}
                title={`Turn off ${n.label.toLowerCase()}`}
                onClick={() => p.onNarrow({ ...p.narrow, [n.key]: false })}
                className="inline-flex min-h-touch shrink-0 items-center rounded-full px-0.5 text-xs font-semibold text-primary-hover"
              >
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-primary-tint py-1 pl-2.5 pr-1.5">
                  {n.label}
                  <X aria-hidden className="size-3.5" />
                </span>
              </button>
            ))}
          </span>
          {stopping ? (
            <button type="button" onClick={p.onStop} aria-label="Stop the reply" title="Stop the reply" className="ml-1 flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full bg-primary text-primary-ink shadow-press transition hover:bg-primary-hover motion-reduce:transition-none">
              <Square aria-hidden className="size-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSend}
              aria-label="Send"
              title={sendWhy}
              data-ready={canSend || undefined}
              className="ml-1 flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full bg-primary text-primary-ink shadow-press transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:border disabled:border-border-strong disabled:bg-surface disabled:text-ink-muted disabled:shadow-none motion-reduce:transition-none"
            >
              <ArrowUp aria-hidden className="size-5" strokeWidth={2.5} />
            </button>
          )}
        </div>
        </div>
      </div>
      {imagesRefused || (triedEarly && p.files.uploading) ? (
        <p role="alert" className={cn("flex items-start gap-1.5 px-1 text-xs", imagesRefused ? "text-attention-text" : "text-ink-muted")}>
          {imagesRefused && <TriangleAlert aria-hidden className="mt-px size-3.5 shrink-0" />}
          {blocked}
        </p>
      ) : (
        waitWhy && (
          <p data-send-why="" className="px-1 text-xs text-ink-muted" aria-live="polite">
            {waitWhy}
          </p>
        )
      )}
      {/*
        The cost is never cut: it may take two lines (conversation 12). On a window with little height it shows while the
        composer is in use — before anything is sent, as rule 11 asks — so the thread keeps the room (conversation 7, 10).
      */}
      <p
        id={`${p.inputId}-cost`}
        data-testid="message-estimate"
        title={costFull ? `${costFull}${filesCounted ? " The files are counted in it." : ""}` : undefined}
        className={cn("flex min-w-0 items-start gap-1.5 px-1 text-xs text-ink-muted", !inUse && (p.inSheet ? "short:hidden" : "low:hidden"))}
        aria-live="polite"
      >
        {p.estimate.kind === "failed" && <TriangleAlert aria-hidden className="size-3.5 shrink-0 text-attention-text" />}
        {/* The composer's whole width, never balanced into a narrow two-line block (conversation #26), and never cut; where
            it must wrap, no "0.5." is left alone on the last line (`pretty`). */}
        <span className="min-w-0 flex-1 [text-wrap:pretty]">
          {/* Said once: while Send waits on the cost, the line above already says so. */}
          {p.estimate.kind === "loading" && !waitWhy && "Working out what a message costs…"}
          {costShort}
          {filesCounted && " Files counted."}
          {p.estimate.kind === "failed" && `What a message costs could not be worked out: ${p.estimate.reason} Its cost is still held before each step and shown with the reply.`}
        </span>
      </p>
    </form>
  );
}

/** The most of the pane the box may take before it scrolls: 40% (conversation #27). */
const BOX_SHARE = 0.4;
/** The most lines it shows before it scrolls. */
const BOX_LINES = 8;

/** The height of the pane the composer sits in: its section, or the window where it stands alone. */
function paneHeight(el: HTMLElement): number {
  return el.closest("section")?.getBoundingClientRect().height || window.innerHeight;
}

/**
 * The box's tallest: eight lines, 40% of the pane, or its own token's cap (less in a phone's sheet), whichever is least —
 * rounded down to whole lines so the last line shown is never cut, and never under two lines.
 */
function boxCap(el: HTMLTextAreaElement, pane: number): number {
  const style = getComputedStyle(el);
  const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5 || 24;
  const token = parseFloat(style.maxHeight);
  const most = Math.min(BOX_LINES * line, pane * BOX_SHARE, Number.isFinite(token) ? token : Infinity);
  return Math.max(2, Math.floor(most / line)) * line;
}

/** `value` once it has stood for `ms`; null at once when it goes. */
function useLasting<T>(value: T | null, ms: number): T | null {
  const [shown, setShown] = useState<T | null>(null);
  useEffect(() => {
    if (value === null) return;
    const timer = window.setTimeout(() => setShown(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return value === null ? null : shown === value ? shown : null;
}

/**
 * The scrolling inside of "What it can use here": the panel round it is opaque, so only its own words fade at its foot,
 * and only while more of them are below (conversation 34) — nothing behind the panel ever shows through.
 */
function PanelBody({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
    read();
    el.addEventListener("scroll", read, { passive: true });
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    watch?.observe(el);
    return () => {
      el.removeEventListener("scroll", read);
      watch?.disconnect();
    };
  }, []);
  return (
    <div ref={ref} data-can-use-body="" data-more={more || undefined} className={cn("min-h-0 overflow-y-auto overscroll-contain bg-surface px-2.5 pb-2.5", more && "fade-b")}>
      {children}
    </div>
  );
}

/** A PDF is read for its words alone (PdfPig), so it is never offered as a way to send a picture. */
function imageRefusal(caps: ConversationCapabilities | null, name: string): string {
  return `${caps?.answerer.kind === "employee" ? (caps.answerer.name ?? name) : "Endgame’s assistant"} reads text only, so an image cannot be sent here, and a picture inside a PDF is not seen either. Take the image off and describe what it shows in words${caps?.answerer.kind === "assistant" ? ", or ask an employee who can look at pictures" : ""}.`;
}

/**
 * Whether the composer is in use (the focus is inside it), for the cost line a window with little height shows only then.
 * Read a moment after the focus moves, and never while a press is held: shown at the focus change of a tap on a tool,
 * the line grew the composer under the finger, so the tool moved before its click and the first tap on Attach, Can use,
 * Actions or Mention did nothing (the controls sweep, a phone on its side).
 */
function useInUse(form: RefObject<HTMLFormElement | null>): boolean {
  const [inUse, setInUse] = useState(false);
  useEffect(() => {
    let pressing = false;
    let timer = 0;
    const read = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!pressing) setInUse(!!form.current?.contains(document.activeElement));
      }, 0);
    };
    const down = () => {
      pressing = true;
    };
    const up = () => {
      pressing = false;
      read();
    };
    document.addEventListener("focusin", read);
    document.addEventListener("focusout", read);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusin", read);
      document.removeEventListener("focusout", read);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, [form]);
  return inUse;
}

/**
 * One of the composer's tools. `off`: why it cannot be used now — it is disabled, and its tooltip says why after its name
 * (final review D3: "Mention" was greyed with only "Mention someone" in its tooltip). A disabled tool always says why.
 */
/** Why every tool waits while what can be used here is still being read. */
const READING = "ready once what it can use here has been read";

function ToolButton({ label, text, showText, onClick, children, pressed, off }: { label: string; text: string; showText: boolean; onClick: () => void; children: ReactNode; pressed?: boolean; off?: string | null }) {
  const disabled = !!off;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-description={off ?? undefined}
      title={off ? `${label}: ${off}` : label}
      aria-pressed={pressed}
      disabled={disabled}
      data-tool={text}
      className={cn(
        // The focus ring sits just outside the tool, never across its name (conversation 20).
        // ONE pressed look for every tool, shown only while its menu or panel is open; hover only darkens the words, so a
        // pointer left resting on a tool never reads as a menu still open (conversation #25).
        "flex min-h-touch min-w-touch shrink-0 flex-col items-center justify-center rounded-sm focus-visible:ring-offset-0 disabled:opacity-40",
        showText && "px-2 py-0.5",
        pressed ? "bg-primary-tint text-primary-hover" : "text-ink-muted hover:text-ink",
      )}
    >
      {children}
      {/* Named under its icon wherever the pane has room, always the same while typing; its name kept in the tooltip and for screen readers. */}
      {showText && (
        <span aria-hidden className="whitespace-nowrap text-xs font-medium leading-tight">
          {text}
        </span>
      )}
    </button>
  );
}
