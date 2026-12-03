import { expect, test, type Page, type TestInfo } from "@playwright/test";

/**
 * Every control does something (the controls sweep). The founder opened the public demo on an iPad on its side and
 * the "Where you are" selector offered only the place he already was, twice; nine rounds of visual review had never
 * pressed every control on a touch screen. This sweep does, in the built demo, standalone (its own strip included), at
 * five sizes — a phone (375 × 812), a phone on its side (1000 × 480, the rail), a tablet (768 × 1024), all three by
 * touch, and two desktops (1280 × 800, 1920 × 1080):
 *
 * 1. Every enabled, visible button, link, menu item, tab, switch, disclosure and sheet row is pressed, each from a
 *    fresh world (`endgameDemo.reset()`, then the route), and must do something a person sees: the address changes, a
 *    dialog, sheet, menu or popover opens or closes, its `aria-expanded` / `aria-selected` / `aria-pressed` /
 *    `aria-checked` changes, the focus moves to another element, a download, a file picker or a new window opens, or
 *    the page itself changes (a confirmation, words, a row). Nothing is exempt for being destructive: in the demo a
 *    destructive control shows its confirmation. A press with none of these is a DEAD control. What a press opens —
 *    a menu, a sheet, a fold — has its own controls pressed in turn, from a fresh world, opening it first.
 * 2. Every list of places or people (a nav, a menu, a sheet's list, a listbox) never holds two entries for the same
 *    place, and never offers only the place you are already in. A sheet or a menu is one list across ALL its sections
 *    (the trail at its top and the places under it, final review T1): no place twice, compared by where an entry goes
 *    (its `data-place`, else its address) and never by its words alone. The place or page you are on is marked
 *    (`aria-current`) and is not a live link or button there; an entry going to the very page on screen is not offered
 *    unmarked (final review T4). No select or listbox offers two choices that read the same (final review T3: a project
 *    and its app, told apart only by an indent a phone's picker does not show).
 * 3. Every disabled control says why: a `title` or `aria-describedby` that is more than its own name, or — the form
 *    rule (`filled`, ARCH-011) — a field in its own form still empty.
 * 4. No console error and no page error while it is pressed.
 *
 * Bounded and deterministic: one test per size and route as the Owner of the busy `default` world; one per size and
 * other persona across its routes; one per size and slice of the scenario registry (`endgameDemo.catalogue()`), each
 * at its own start route. A persona or a scenario presses only what the Owner's same screen does not hold (by kind and
 * name), and a screen other than home presses only the parts of the frame that home does not hold. A control repeated
 * on one screen (every row's "Open") is pressed once. At most `CAP` presses a screen, taken round-robin across kinds,
 * so a crowded page never skips a kind. Every world is held still (the demo's clock paused) from its first moment.
 *
 * Run one size with `-g "1280×800"`; `DEMO_WORKERS=3` runs its tests side by side. To look into a finding:
 * `SWEEP_DEBUG=1` prints every press and what it did, `SWEEP_ONLY=<regex>` presses only the controls so named,
 * `SWEEP_SCENARIO=<name>` walks only that scenario, `SWEEP_NOISE=1` prints what changed on the page before a press.
 */

const SUB = "/technologies.fa.endgame/demo/index.html";

// Every test starts from its own page and its own world: they may run side by side (`DEMO_WORKERS`).
test.describe.configure({ mode: "parallel" });

interface Size {
  name: string;
  width: number;
  height: number;
  touch: boolean;
}

const SIZES: Size[] = [
  { name: "phone 375×812", width: 375, height: 812, touch: true },
  { name: "phone on its side 1000×480", width: 1000, height: 480, touch: true },
  { name: "tablet 768×1024", width: 768, height: 1024, touch: true },
  { name: "desktop 1280×800", width: 1280, height: 800, touch: false },
  { name: "desktop 1920×1080", width: 1920, height: 1080, touch: false },
];

/** Presses on one screen at most (first level), and inside one thing a press opened. */
const CAP = 36;
const CAP_INSIDE = 14;

/** Every screen of the console, as the Owner of the busy default world reaches it. `{…}` names a thing of the default world. */
const ROUTES = [
  "/",
  "/tree?scope=northwind",
  "/tree?scope=northwind/technologies",
  "/tree?scope=northwind/technologies/court-booking",
  "{apps}",
  "/runs/{run}",
  "/runs/{research}",
  "/ideas/{idea}",
  "/ideas/{researching}",
  "/employees/{employee}",
  "/hires?scope=northwind",
  "/hires/{hire}",
  "/people?scope=northwind",
  "/credits",
  "/secrets?scope=northwind",
  "/notifications",
  "/account",
  "/autonomy?scope=northwind",
  "/assistants",
  "/suggestions?scope=northwind",
  "/operator-access",
  "/system",
  "/start",
];

const PERSONAS = ["admin", "builder", "viewer", "operator", "two-organisations", "signed-out", "first-run", "no-role"];

/** The scenario registry is walked in this many slices a size. */
const SLICES = 8;

interface Control {
  key: string;
  kind: string;
  name: string;
  area: "page" | "frame" | "layer";
  /** Where a link goes (its console route), or "". */
  to: string;
}

interface Finding {
  what: "dead" | "duplicate" | "only-here" | "current-live" | "current-unmarked" | "same-label" | "unexplained-disabled" | "error" | "cannot-press";
  size: string;
  persona: string;
  scenario: string;
  route: string;
  control: string;
  detail: string;
}

/* ------------------------------------------------------------------------------------------------------------------
 * In the page: finding the controls, watching what a press does, and the list and disabled checks. Installed before
 * the demo's own script, self-contained (it is serialised into the page).
 * ---------------------------------------------------------------------------------------------------------------- */

function installSweep() {
  const CONTROL = [
    "a[href]",
    "button",
    "summary",
    "[role=button]",
    "[role=link]",
    "[role=menuitem]",
    "[role=menuitemradio]",
    "[role=menuitemcheckbox]",
    "[role=tab]",
    "[role=option]",
    "[role=switch]",
    "[role=checkbox]",
    "[role=radio]",
    "input[type=checkbox]",
    "input[type=radio]",
  ].join(",");
  const LAYER = "[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [data-confirm], [popover]";
  const OVERLAY = "[data-demo-cursor], [data-demo-ring], [data-demo-marker], [data-demo-spotlight]";

  const shown = (el: Element): boolean => {
    if (!(el instanceof HTMLElement)) return false;
    if (el.closest("[hidden], [inert], [aria-hidden=true]")) return false;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    // Off the page sideways (a sheet slid away) is not on screen.
    if (r.right <= 0 || r.left >= document.documentElement.clientWidth) return false;
    const st = getComputedStyle(el);
    if (st.clip === "rect(0px, 0px, 0px, 0px)" || st.clipPath === "inset(50%)") return false;
    return true;
  };
  const text = (el: Element | null | undefined) => ((el as HTMLElement | null)?.innerText ?? el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const nameOf = (el: Element): string => {
    const label = el.getAttribute("aria-label");
    if (label?.trim()) return label.trim();
    const by = el.getAttribute("aria-labelledby");
    if (by) {
      const t = by.split(/\s+/).map((id) => text(document.getElementById(id))).join(" ").trim();
      if (t) return t;
    }
    if (el instanceof HTMLInputElement && el.labels?.length) return text(el.labels[0]);
    const t = text(el);
    if (t) return t;
    return (el.getAttribute("title") ?? el.querySelector("img[alt]")?.getAttribute("alt") ?? "").trim();
  };
  const kindOf = (el: Element): string => {
    const role = el.getAttribute("role");
    if (role) return role;
    const tag = el.tagName.toLowerCase();
    if (tag === "a") return "link";
    if (tag === "summary") return "disclosure";
    if (el instanceof HTMLInputElement) return el.type;
    if (el.hasAttribute("aria-haspopup")) return "menu-button";
    if (el.hasAttribute("aria-expanded")) return "disclosure";
    return "button";
  };
  const disabledOf = (el: Element) => (el as HTMLButtonElement).disabled === true || el.getAttribute("aria-disabled") === "true" || !!el.closest("fieldset:disabled");
  const layers = () => [...document.querySelectorAll(LAYER)].filter((l) => shown(l) && !l.closest(OVERLAY));
  const areaOf = (el: Element): Control["area"] => (el.closest(LAYER) ? "layer" : el.closest("main") ? "page" : "frame");

  /** The controls on screen, inside `within` when given, in document order, each with a key that finds it again. */
  /** The choice already made (the selected tab, the checked option, the link to this very page): pressing it again is not asked to do anything. */
  function chosenNow(el: Element): boolean {
    // A control that opens something (More, a menu) is pressed even where it is marked as where you are: what it opens is
    // checked too (final review T4: More, marked on Hiring, was never opened there, so Hiring in it was never seen).
    if (el.hasAttribute("aria-expanded") || el.hasAttribute("aria-haspopup")) return false;
    if (["page", "true", "location", "step"].includes(el.getAttribute("aria-current") ?? "")) return true;
    if (["tab", "option", "radio", "menuitemradio"].includes(el.getAttribute("role") ?? "") && (el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-checked") === "true")) return true;
    // The pressed half of a switch of several (Normal | Technical): the choice made, as a checked radio is.
    const group = el.getAttribute("aria-pressed") === "true" ? el.parentElement?.closest("[role=group], [role=radiogroup], [role=toolbar]") : null;
    if (group && group.querySelectorAll("[aria-pressed]").length > 1) return true;
    return el instanceof HTMLInputElement && el.type === "radio" && el.checked;
  }

  function controls(within?: Element | null): (Control & { el: HTMLElement; disabled: boolean; current: boolean })[] {
    const root = within ?? document.body;
    const seen = new Map<string, number>();
    const out: (Control & { el: HTMLElement; disabled: boolean; current: boolean })[] = [];
    for (const el of root.querySelectorAll<HTMLElement>(CONTROL)) {
      if (el.closest(OVERLAY) || !shown(el)) continue;
      // A control inside another control (a link's own icon button) is pressed through the outer one.
      if (el.parentElement?.closest(CONTROL) && !el.closest(LAYER)?.contains(el.parentElement.closest(CONTROL))) continue;
      const kind = kindOf(el);
      const name = nameOf(el);
      const area = areaOf(el);
      const base = `${area}|${kind}|${name}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      out.push({ key: `${base}|${n}`, kind, name, area, to: el.getAttribute("href") !== null ? targetOf(el) : "", el, disabled: disabledOf(el), current: chosenNow(el) });
    }
    return out;
  }

  function find(key: string, within?: Element | null) {
    return controls(within).find((c) => c.key === key)?.el ?? null;
  }

  /** Where a place entry goes: its console address, or its label. */
  function targetOf(el: Element): string {
    const href = el.getAttribute("href");
    if (href) {
      const u = new URL(href, location.href);
      const route = u.hash.startsWith("#/") ? u.hash.slice(1) : `${u.pathname}${u.search}${u.hash}`;
      return route.replace(/\/(?=\?|$)/, "") || "/";
    }
    return `label:${nameOf(el)}`;
  }
  function currentRoute() {
    const h = location.hash.startsWith("#/") ? location.hash.slice(1) : "/";
    return h.replace(/\/(?=\?|$)/, "") || "/";
  }
  /** Marked as where you are: the trail's last step, the selected option. */
  const isCurrent = (el: Element) => ["page", "true", "location", "step"].includes(el.getAttribute("aria-current") ?? "") || (["option", "menuitemradio"].includes(el.getAttribute("role") ?? "") && (el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-checked") === "true"));

  /** Lists of places or people on screen: every nav, menu, listbox, and every list inside a dialog or sheet. */
  function placeLists(within: Element | null): Element[] {
    const out = new Set<Element>();
    const root = within ?? document;
    const inside = (x: Element) => !within || within.contains(x) || x.contains(within);
    for (const n of [...root.querySelectorAll("nav, [role=menu], [role=listbox]"), ...(within?.matches("nav, [role=menu], [role=listbox]") ? [within] : [])]) if (shown(n) && !n.closest(OVERLAY) && inside(n)) out.add(n);
    for (const l of within ? [within] : layers()) for (const list of l.querySelectorAll("ul, ol, [role=list]")) if (shown(list) && (within || l.matches(LAYER))) out.add(list);
    return [...out];
  }
  function entriesOf(list: Element): HTMLElement[] {
    return [...list.querySelectorAll<HTMLElement>("a[href], [role=menuitem], [role=menuitemradio], [role=option], [role=link], [data-place]")].filter((e) => shown(e) && !e.closest("[data-markdown]"));
  }
  /** Where an entry goes: the place it names (`data-place`), else its address and words. */
  const whereTo = (e: Element) => (e.getAttribute("data-place") !== null ? `place ${e.getAttribute("data-place")}` : `${targetOf(e)} as ${JSON.stringify(nameOf(e))}`);
  /** The visible words of a choice, as a picker shows them: no indent, no runs of spaces. */
  const optionWords = (o: Element) => (o.textContent ?? "").replace(/[\s\u00a0\u2002\u2003]+/g, " ").trim();
  function listName(list: Element): string {
    return list.getAttribute("aria-label") ?? text(list.closest(LAYER)?.querySelector("h1, h2, h3")) ?? list.tagName.toLowerCase();
  }
  function checkPlaces(selector?: string): { what: "duplicate" | "only-here" | "current-live" | "current-unmarked" | "same-label"; control: string; detail: string }[] {
    const out: { what: "duplicate" | "only-here" | "current-live" | "current-unmarked" | "same-label"; control: string; detail: string }[] = [];
    const within = selector ? document.querySelector(selector) : null;
    if (selector && !within) return out;
    for (const list of placeLists(within)) {
      const entries = entriesOf(list);
      // A nested list is checked as its own list; here only the entries that are this list's own.
      const own = entries.filter((e) => [...list.querySelectorAll("nav, [role=menu], [role=listbox]")].every((inner) => inner === list || !inner.contains(e)));
      // Two entries with the same words going to the same place: the same entry twice.
      const byTarget = new Map<string, HTMLElement[]>();
      for (const e of own) {
        const t = `${targetOf(e)} as ${JSON.stringify(nameOf(e))}`;
        byTarget.set(t, [...(byTarget.get(t) ?? []), e]);
      }
      for (const [t, es] of byTarget) {
        if (es.length < 2) continue;
        // One card's title and its own "Open" are one entry: two entries are two rows of the list.
        const rows = new Set(es.map((e) => e.closest("li, [role=listitem], [role=menuitem], [role=option], tr") ?? e));
        if (rows.size < 2) continue;
        out.push({ what: "duplicate", control: listName(list), detail: `${es.length} entries go to ${t}` });
      }
    }
    // A menu, or a sheet of places, that offers only where you already are, or names it and offers nothing: nothing to choose.
    const lists = placeLists(within);
    const scopes = new Set<Element>();
    for (const list of lists) {
      const scope = list.closest(LAYER) ?? (list.matches("[role=menu], [role=listbox]") ? list : null);
      if (scope) scopes.add(scope);
    }
    for (const scope of scopes) {
      const own = lists.filter((l) => scope.contains(l)).flatMap(entriesOf);
      const name = listName(lists.find((l) => scope.contains(l)) ?? scope);
      // (a) One list across all its sections: the trail at the top and the places under it name each place once.
      const byPlace = new Map<string, Set<Element>>();
      for (const e of new Set(own)) {
        const row = e.closest("li, [role=listitem], [role=menuitem], [role=option], tr") ?? e;
        const t = whereTo(e);
        byPlace.set(t, new Set([...(byPlace.get(t) ?? []), row]));
      }
      for (const [t, rows] of byPlace) if (rows.size > 1) out.push({ what: "duplicate", control: name, detail: `${rows.size} entries across its sections go to ${t}` });
      // (b) Where you are is marked and is not a live link or button; the page on screen is never offered unmarked.
      for (const e of new Set(own)) {
        const live = e.matches("a[href], button:not(:disabled), [role=menuitem], [role=link], [role=option]");
        if (live && isCurrent(e) && !e.matches("[role=option], [role=menuitemradio]")) out.push({ what: "current-live", control: name, detail: `where you are, ${JSON.stringify(nameOf(e))}, is a live ${e.tagName.toLowerCase()}: pressing it only closes the ${name}` });
        if (e.matches("a[href]") && e.getAttribute("data-place") === null && !isCurrent(e) && targetOf(e) === currentRoute()) out.push({ what: "current-unmarked", control: name, detail: `it offers ${JSON.stringify(nameOf(e))}, the page on screen, as a link with no mark` });
      }
      const here = lists.filter((l) => scope.contains(l)).flatMap((l) => [...l.querySelectorAll("[aria-current]")]).filter((e) => shown(e) && isCurrent(e));
      if (own.length === 0 && here.length === 0) continue;
      const choices = [...new Set(own)].filter((e) => !isCurrent(e));
      if (choices.length === 0) out.push({ what: "only-here", control: name, detail: `it offers only where you are: ${[...new Set([...own, ...here])].map(nameOf).map((n) => JSON.stringify(n)).join(", ")}` });
    }
    // (c) No picker offers two choices that read the same: a phone's picker shows the words alone.
    const pickers = [...(within ?? document).querySelectorAll("select, [role=listbox]"), ...(within?.matches("select, [role=listbox]") ? [within] : [])].filter((x) => shown(x) || (x instanceof HTMLSelectElement && !!x.parentElement && shown(x.parentElement)));
    for (const picker of new Set(pickers)) {
      const words = [...picker.querySelectorAll("option, [role=option]")].map(optionWords).filter(Boolean);
      const twice = [...new Set(words.filter((w, i) => words.indexOf(w) !== i))];
      if (twice.length) out.push({ what: "same-label", control: nameOf(picker) || "a picker", detail: `two choices read the same: ${twice.map((w) => JSON.stringify(w)).join(", ")}` });
    }
    return out;
  }

  /** Disabled controls that do not say why. */
  function checkDisabled(selector?: string): { control: string; detail: string }[] {
    const out: { control: string; detail: string }[] = [];
    const within = selector ? document.querySelector(selector) : null;
    if (selector && !within) return out;
    for (const c of controls(within)) {
      if (!c.disabled) continue;
      const el = c.el;
      const name = c.name;
      const title = (el.getAttribute("title") ?? "").trim();
      if (title && title !== name) continue;
      // Its own description, or its group's (a fieldset or radio group locked for this role, its reason at its foot).
      const group = el.closest("fieldset[aria-describedby], [role=radiogroup][aria-describedby], [role=group][aria-describedby]");
      const described = `${el.getAttribute("aria-describedby") ?? ""} ${group?.getAttribute("aria-describedby") ?? ""}`.split(/\s+/).filter(Boolean).map((id) => text(document.getElementById(id))).join(" ").trim();
      if (described) continue;
      // The form rule: its form (or the card holding it with its fields) has a field still empty.
      const form = el.closest("form") ?? el.closest("section, [role=region], [data-confirm], [role=dialog]");
      const empty = form && [...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select")].some((f) => shown(f) && !f.disabled && f.value.trim() === "");
      if (empty) continue;
      out.push({ control: `${c.kind} "${name}"`, detail: "disabled with no reason given (no title, no aria-describedby, no empty field in its form)" });
    }
    return out;
  }

  // ---- watching one press ----
  let observer: MutationObserver | null = null;
  let noisy = new WeakMap<Node, Set<string>>();
  let seen: MutationRecord[] = [];
  let before: { url: string; layers: Element[]; aria: string; active: Element | null; scroll: number; target: HTMLElement; region: Element } | null = null;
  const REGION = "li, tr, form, [data-confirm], article, section, [role=region], [role=dialog], [role=menu], [role=listbox], aside, nav, header, footer, main";
  const ariaOf = (el: Element) => ["aria-expanded", "aria-selected", "aria-pressed", "aria-checked", "aria-disabled", "disabled", "data-state", "open"].map((a) => `${a}=${el.getAttribute(a)}`).join(";") + `;checked=${(el as HTMLInputElement).checked}`;
  /** A change that changed nothing (an attribute set to the value it had), or one that was already happening before the press. */
  const ignorable = (m: MutationRecord) => {
    const n = m.target;
    const el = n instanceof Element ? n : n.parentElement;
    if (!el) return true;
    if (el.closest(OVERLAY)) return true;
    if (m.type === "attributes" && (m.attributeName === "data-sweep-target" || m.attributeName === "data-sweep-layer" || m.attributeName === "data-sweep-region" || m.attributeName?.startsWith("data-demo"))) return true;
    if (m.type === "attributes" && n instanceof Element && m.attributeName && n.getAttribute(m.attributeName) === m.oldValue) return true;
    if (m.type === "characterData" && n.textContent === m.oldValue) return true;
    return noisy.get(n)?.has(`${m.type}:${m.attributeName ?? ""}`) ?? false;
  };
  function watch(onto: Node[]) {
    observer?.disconnect();
    seen = [];
    observer = new MutationObserver((list) => {
      for (const m of list) if (!ignorable(m)) seen.push(m);
    });
    for (const n of onto) observer.observe(n, { subtree: true, childList: true, attributes: true, characterData: true, attributeOldValue: true, characterDataOldValue: true });
  }

  const api = {
    controls: (within?: string) => controls(within ? document.querySelector(within) : null).map(({ key, kind, name, area, to, disabled, current }) => ({ key, kind, name, area, to, disabled, current })),
    /** Marks the control with this key (inside the layer a key names, when given) for the test to press. */
    mark(key: string): boolean {
      document.querySelectorAll("[data-sweep-target]").forEach((e) => e.removeAttribute("data-sweep-target"));
      const el = find(key);
      if (!el) return false;
      el.setAttribute("data-sweep-target", "");
      return true;
    },
    /** Starts listening for noise (live clocks): what changes now, before the press, is not the press's doing. */
    listen() {
      noisy = new WeakMap();
      watch([document.documentElement]);
    },
    /** What changed while listening becomes noise; then the press is watched. */
    arm(): boolean {
      for (const m of seen) noisy.set(m.target, new Set([...(noisy.get(m.target) ?? []), `${m.type}:${m.attributeName ?? ""}`]));
      (window as unknown as { __noise: string[] }).__noise = seen.map((m) => {
        const el = m.target instanceof Element ? m.target : m.target.parentElement;
        return `${m.type}${m.attributeName ? `:${m.attributeName}` : ""}@${el?.tagName.toLowerCase()}.${String(el?.className).slice(0, 40)} ${(el?.textContent ?? "").slice(0, 30)}`;
      });
      const target = document.querySelector<HTMLElement>("[data-sweep-target]");
      if (!target) return false;
      before = { url: location.href, layers: layers(), aria: ariaOf(target), active: document.activeElement, scroll: window.scrollY, target, region: target.parentElement?.closest(REGION) ?? document.body };
      watch([document.documentElement]);
      return true;
    },
    /** What the press did, as words; empty when it did nothing a person sees. */
    effect(): string[] {
      if (!before) return ["(not armed)"];
      const out: string[] = [];
      const t = before.target;
      const region = before.region;
      if (location.href !== before.url) out.push(`address → ${currentRoute()}`);
      const now = layers();
      const had = before.layers;
      const opened = now.filter((l) => !had.includes(l));
      const closed = had.filter((l) => !now.includes(l));
      if (opened.length) out.push(`opened ${opened.map((l) => l.getAttribute("role") ?? l.tagName.toLowerCase()).join(", ")}`);
      if (closed.length) out.push(`closed ${closed.map((l) => l.getAttribute("role") ?? l.tagName.toLowerCase()).join(", ")}`);
      if (t.isConnected && ariaOf(t) !== before.aria) out.push("its state changed");
      const active = document.activeElement;
      if (active && active !== before.active && active !== t && active !== document.body && !t.contains(active)) out.push(`focus → ${active.tagName.toLowerCase()}`);
      if (Math.abs(window.scrollY - before.scroll) > 120) out.push("scrolled");
      // A change in the control's own region (its row, card, form, section or bar), or a message that says something
      // (a status, an alert) wherever it appears; a list refreshed elsewhere on its own is not the press's doing.
      const live = (n: Node) => {
        const el = n instanceof Element ? n : n.parentElement;
        return !!el?.closest("[role=status], [role=alert], [aria-live]");
      };
      const changed = seen.filter((m) => !(m.type === "attributes" && m.target === t && (m.attributeName === "class" || m.attributeName === "style")) && (region.contains(m.target) || live(m.target) || [...m.addedNodes].some((n) => n instanceof Element && n.matches("[role=status], [role=alert], [aria-live]"))));
      const where = (m: MutationRecord) => {
        const el = m.target instanceof Element ? m.target : m.target.parentElement;
        const added = [...m.addedNodes, ...m.removedNodes].map((n) => (n instanceof Element ? `${n.tagName.toLowerCase()}${n.getAttribute("data-sonner-toaster") !== null ? "[toaster]" : ""}:${(n.textContent ?? "").slice(0, 24)}` : `#text:${(n.textContent ?? "").slice(0, 24)}`)).join("+");
        return `${m.type}${m.attributeName ? `:${m.attributeName}` : ""}@${el?.tagName.toLowerCase() ?? "?"}${el?.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")?.slice(0, 30)}]` : ""}${added ? `{${added}}` : ""} "${(el?.textContent ?? "").slice(0, 30)}"`;
      };
      if (!t.isConnected || changed.length) out.push(`page changed (${changed.length}: ${[...new Set(changed.map(where))].slice(0, 3).join(", ")})`);
      return out;
    },
    /** The layers on screen now, by a selector that finds each again (for pressing what a press opened). */
    openedSince(): string[] {
      const had = before?.layers;
      if (!had) return [];
      return layers().filter((l) => !had.includes(l)).map((l, i) => {
        l.setAttribute("data-sweep-layer", String(i));
        return `[data-sweep-layer="${i}"]`;
      });
    },
    /** What a disclosure opened: its `aria-controls`, when it names one on screen. */
    expandedRegion(): string | null {
      const t = before?.target;
      if (!t?.isConnected || t.getAttribute("aria-expanded") !== "true") return null;
      const id = t.getAttribute("aria-controls");
      const region = id ? document.getElementById(id) : null;
      if (!region || !shown(region)) return null;
      region.setAttribute("data-sweep-region", "");
      return "[data-sweep-region]";
    },
    stop() {
      observer?.disconnect();
      observer = null;
    },
    checkPlaces,
    checkDisabled,
  };
  (window as unknown as { __sweep: typeof api }).__sweep = api;
}

type Sweep = {
  controls: (within?: string) => (Control & { disabled: boolean; current: boolean })[];
  mark: (key: string) => boolean;
  listen: () => void;
  arm: () => boolean;
  effect: () => string[];
  openedSince: () => string[];
  expandedRegion: () => string | null;
  stop: () => void;
  checkPlaces: (within?: string) => { what: "duplicate" | "only-here" | "current-live" | "current-unmarked" | "same-label"; control: string; detail: string }[];
  checkDisabled: (within?: string) => { control: string; detail: string }[];
};
interface Catalogue {
  scenarios: { name: string; route: string; persona: string | null }[];
  personas: string[];
  routes: string[];
  world: {
    nodes: { path: string; level: string }[];
    apps: { id: string; path: string }[];
    runs: { id: string; kind: string; status: string }[];
    ideas: { id: string; status: string }[];
    employees: { id: string; kind: string; status: string }[];
    hires: { id: string; status: string }[];
    names: string[];
  };
}
type Demo = {
  goto: (a: { route?: string; persona?: string; scenario?: string }) => Promise<void>;
  reset: () => void;
  settled: (ms: number) => Promise<void>;
  clock: (a: { pause?: boolean }) => unknown;
  catalogue: (routes?: string[]) => Catalogue;
};

/* ------------------------------------------------------------------------------------------------------------------
 * In the test.
 * ---------------------------------------------------------------------------------------------------------------- */

const sweep = <R, A = undefined>(page: Page, fn: (s: Sweep, a: A) => R, arg?: A) =>
  page.evaluate(([f, a]) => new Function("s", "a", `return (${f})(s, a)`)((window as unknown as { __sweep: Sweep }).__sweep, a) as R, [fn.toString(), arg] as const);

/**
 * A control's identity across rows, screens and personas: its kind and its name, with the names of the world's things
 * (a division, an app, a person) taken out — every row's "Change the cap on …" is one control.
 */
class Identity {
  private names: RegExp | null = null;
  learn(names: string[]) {
    const words = [...new Set(names)].filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
    this.names = words.length ? new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g") : null;
  }
  of(c: { kind: string; name: string; to?: string }) {
    const name = (this.names ? c.name.replace(this.names, "{thing}") : c.name).replace(/\d[\d,.]*/g, "{n}");
    // A link is also where it goes: a link to an app and a link to a person are two controls.
    return `${c.kind}|${name}|${screenOf(c.to ?? "").replace(/[?#].*$/, "")}`;
  }
}

class Sweeper {
  findings: Finding[] = [];
  presses = 0;
  private errors: string[] = [];
  private events: string[] = [];
  private off: (() => void)[] = [];
  /** Whether the last press may have changed the world (anything but a link that only moved the address). */
  private dirty = true;

  constructor(
    private page: Page,
    private size: Size,
    public persona: string,
    public scenario: string,
    private id: Identity,
  ) {
    const on = <T>(event: string, fn: (x: T) => void) => {
      page.on(event as "console", fn as unknown as () => void);
      this.off.push(() => page.off(event as "console", fn as unknown as () => void));
    };
    on<Error>("pageerror", (e) => this.errors.push(e.message));
    on<{ type: () => string; text: () => string }>("console", (m) => {
      if (m.type() === "error") this.errors.push(m.text());
    });
    on("download", () => this.events.push("download"));
    on("filechooser", () => this.events.push("file picker"));
    on("popup", () => this.events.push("new window"));
    on<{ message: () => string; dismiss: () => Promise<void> }>("dialog", (d) => {
      this.events.push(`browser dialog: ${d.message()}`);
      void d.dismiss();
    });
  }

  dispose() {
    for (const f of this.off) f();
    this.off = [];
  }

  async open() {
    await this.page.goto(`${SUB}?scenario=${encodeURIComponent(this.scenario)}&persona=${encodeURIComponent(this.persona)}`);
    await this.page.waitForFunction(() => !!(window as unknown as { endgameDemo?: unknown }).endgameDemo);
    await this.page.evaluate(() => (window as unknown as { endgameDemo: Demo }).endgameDemo.clock({ pause: true }));
    await this.settle();
    const cat = await this.page.evaluate(() => (window as unknown as { endgameDemo: Demo }).endgameDemo.catalogue());
    this.id.learn(cat.world.names);
    this.dirty = true;
  }

  private async settle() {
    await this.page.evaluate(async () => {
      const d = (window as unknown as { endgameDemo: Demo }).endgameDemo;
      await d.settled(4000);
      d.clock({ pause: true });
    });
    // Animations (a sheet sliding in) end before anything is measured.
    await this.page.waitForTimeout(100);
  }

  /** A fresh world at a route: rebuilt from its scenario, unless the press before only followed a link. */
  async fresh(route: string) {
    const dirty = this.dirty;
    await this.page.evaluate(
      async ([r, d]) => {
        const demo = (window as unknown as { endgameDemo: Demo }).endgameDemo;
        if (d) demo.reset();
        // Held still from the first moment, so every fresh world is the same world: a live run moving on between the
        // reset and the press took away what the press before had found (an approval answered by the clock).
        demo.clock({ pause: true });
        await demo.goto({ route: r });
      },
      [route, dirty] as const,
    );
    await this.settle();
    // A press before may still move the page once its answer lands (a build started from a verdict opens its run): the
    // route is opened again until it holds.
    // A screen that sends this person elsewhere lands in the same place again: that is where it is swept.
    let landed = "";
    for (let i = 0; i < 3; i++) {
      await this.page.waitForTimeout(i === 0 ? 150 : 300);
      const at = decodeURIComponent(await this.page.evaluate(() => (location.hash.startsWith("#/") ? location.hash.slice(1) : "/")));
      if (at === decodeURIComponent(route) || at === landed) break;
      landed = at;
      await this.goto(route);
    }
    await this.page.evaluate(() => window.scrollTo(0, 0));
    this.dirty = true;
  }

  async goto(route: string, persona?: string) {
    await this.page.evaluate(async (a) => (window as unknown as { endgameDemo: Demo }).endgameDemo.goto(a), persona ? { route, persona } : { route });
    await this.settle();
    this.dirty = true;
  }

  controlsNow(within?: string) {
    return sweep(this.page, (s, w) => s.controls(w), within);
  }

  key(c: { kind: string; name: string; to?: string }) {
    return this.id.of(c);
  }

  /** The list and disabled checks on what is on screen now. */
  async check(route: string, where: string, within?: string) {
    for (const p of await sweep(this.page, (s, w) => s.checkPlaces(w), within)) this.add(p.what, route, `${where}: ${p.control}`, p.detail);
    for (const d of await sweep(this.page, (s, w) => s.checkDisabled(w), within)) this.add("unexplained-disabled", route, `${where}: ${d.control}`, d.detail);
  }

  add(what: Finding["what"], route: string, control: string, detail: string) {
    const f: Finding = { what, size: this.size.name, persona: this.persona, scenario: this.scenario, route, control, detail };
    const same = (x: Finding) => x.what === f.what && x.route === f.route && x.control === f.control && x.detail === f.detail;
    if (!this.findings.some(same)) this.findings.push(f);
  }

  /**
   * Presses one control from a fresh world: opens `route`, replays `path` (the presses that open what it is in), then
   * presses it and records what it did. Returns what it opened, for pressing inside.
   */
  async press(route: string, path: string[], c: Control, label: string): Promise<string | null> {
    this.presses += 1;
    await this.fresh(route);
    for (const step of path) {
      // What opens it may arrive a moment after the screen settles (an approval a live run reaches): waited for, briefly.
      for (let i = 0; i < 20 && !(await sweep(this.page, (s, k) => s.mark(k), step)); i++) await this.page.waitForTimeout(150);
      if (!(await sweep(this.page, (s, k) => s.mark(k), step))) {
        if (process.env.SWEEP_DEBUG) console.log(`gone: ${step} at ${await this.page.evaluate(() => location.hash)} among ${(await this.controlsNow()).map((x) => x.key).join(" ; ")}`);
        this.add("cannot-press", route, label, "what opens it is gone after a fresh start");
        return null;
      }
      if ((await this.click()) !== true) return null;
      await this.page.waitForTimeout(250);
    }
    let pressed: true | string = "never found";
    // A screen that draws a control anew as it settles (the conversation's replies) takes it from under the press: found
    // again by its key and pressed again, at most three times.
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!(await sweep(this.page, (s, k) => s.mark(k), c.key))) {
        // Shown only for a moment after the screen opened (a toast that left): not a control a person can count on.
        if (attempt === 0) return null;
        break;
      }
      await this.page.locator("[data-sweep-target]").scrollIntoViewIfNeeded().catch(() => undefined);
      await sweep(this.page, (s) => s.listen());
      await this.page.waitForTimeout(120);
      await sweep(this.page, (s) => s.arm());
      this.errors = [];
      this.events = [];
      pressed = await this.click();
      if (pressed === true || (await this.page.locator("[data-sweep-target]").count()) > 0) break;
    }
    if (pressed !== true) {
      this.add("cannot-press", route, label, pressed);
      return null;
    }
    let effects: string[] = [];
    for (let waited = 0; waited < 1400; waited += 70) {
      await this.page.waitForTimeout(70);
      effects = [...this.events, ...(await sweep(this.page, (s) => s.effect()).catch(() => ["page changed (navigated)"]))];
      if (effects.length) break;
    }
    const moved = effects.some((e) => e.startsWith("address"));
    let inside: string | null = null;
    if (!moved && effects.some((e) => e.startsWith("opened") || e === "its state changed")) {
      // Let what it opened finish arriving (a fetch, a sheet's animation) before reading it.
      await this.page.waitForTimeout(200);
      inside = await sweep(this.page, (s) => s.openedSince()[0] ?? s.expandedRegion()).catch(() => null);
    }
    await sweep(this.page, (s) => s.stop()).catch(() => undefined);
    // What the press started finishes here (an answer that then moves the page to the new run), never inside the next
    // press's fresh world.
    await this.page.evaluate(() => (window as unknown as { endgameDemo: Demo }).endgameDemo.settled(3000)).catch(() => undefined);
    // Following a link changes nothing in the world: the next press needs only the route again.
    this.dirty = !(path.length === 0 && c.kind === "link" && moved);
    if (process.env.SWEEP_NOISE) console.log(`noise: ${JSON.stringify(await this.page.evaluate(() => (window as unknown as { __noise: string[] }).__noise).catch(() => []))}`);
    if (process.env.SWEEP_DEBUG) console.log(`press ${route} ${label} → ${effects.join("; ") || "NOTHING"}${inside ? ` [inside ${inside}]` : ""}`);
    if (!effects.length) this.add("dead", route, label, "pressed, and nothing a person sees happened");
    for (const e of this.errors) this.add("error", route, label, e.slice(0, 300));
    return inside;
  }

  private async click(): Promise<true | string> {
    const target = this.page.locator("[data-sweep-target]");
    try {
      if (this.size.touch) await target.tap({ timeout: 2000 });
      else await target.click({ timeout: 2000 });
      return true;
    } catch (e) {
      const m = String((e as Error).message ?? e);
      const why = /<[^\n]{0,160}?intercepts pointer events/.exec(m)?.[0] ?? /element is not (visible|enabled|stable)/.exec(m)?.[0] ?? m.split("\n")[0];
      return `could not be pressed: ${why?.slice(0, 200)}`;
    }
  }

  /**
   * Every control on the screen at `route` whose identity is not in `known`, pressed; and what each opens, pressed inside.
   * `known` grows with what was pressed, so a later screen in the same test presses only what is new to it.
   */
  async pressAll(route: string, known: Set<string>, frameKnown: Set<string>) {
    await this.fresh(route);
    await this.check(route, "screen");
    const all = await this.controlsNow();
    const only = process.env.SWEEP_ONLY ? new RegExp(process.env.SWEEP_ONLY) : null;
    const fresh = all.filter((c) => !c.disabled && !c.current && (!only || only.test(c.name)) && !known.has(this.key(c)) && !(c.area === "frame" && frameKnown.has(this.key(c))));
    const chosen = choose(fresh, CAP, (c) => this.key(c));
    for (const c of all) known.add(this.key(c));
    for (const c of chosen) {
      const label = `${c.area} ${c.kind} "${c.name}"`;
      const inside = await this.press(route, [], c, label);
      if (!inside) continue;
      // What it opened: its lists and disabled controls checked, then each of its controls pressed with it open.
      await this.check(route, `inside ${label}`, inside);
      const within = await this.controlsNow(inside);
      const layer = inside.startsWith("[data-sweep-layer");
      const inner = choose(
        within.filter((x) => !x.disabled && !x.current && (!layer || x.area === "layer") && x.key !== c.key),
        CAP_INSIDE,
        (x) => this.key(x),
      );
      for (const x of inner) await this.press(route, [c.key], x, `${label} → ${x.kind} "${x.name}"`);
    }
  }
}

/** One of each identity, at most `cap`, taken round-robin across kinds so no kind is skipped. */
function choose<T extends Control>(list: T[], cap: number, identity: (c: T) => string): T[] {
  const unique = new Map<string, T>();
  for (const c of list) if (!unique.has(identity(c))) unique.set(identity(c), c);
  const byKind = new Map<string, T[]>();
  for (const c of unique.values()) byKind.set(c.kind, [...(byKind.get(c.kind) ?? []), c]);
  const out: T[] = [];
  const queues = [...byKind.values()];
  while (out.length < cap && queues.some((q) => q.length)) for (const q of queues) if (q.length && out.length < cap) out.push(q.shift() as T);
  return out;
}

function report(findings: Finding[], info: TestInfo, presses: number): string {
  console.log(`CONTROLS-STAT ${JSON.stringify({ test: `${info.titlePath.slice(-2).join(" › ")}`, presses, findings: findings.length })}`);
  for (const f of findings) console.log(`CONTROLS-FINDING ${JSON.stringify(f)}`);
  return findings.map((f) => `${f.what.toUpperCase()} · ${f.size} · ${f.persona} · ${f.scenario} · ${f.route} · ${f.control} — ${f.detail}`).join("\n");
}

/** The default world's things, so `{apps}` and the rest become real routes. */
function expand(cat: Catalogue, routes: string[] = ROUTES): string[] {
  const w = cat.world;
  const pick: Record<string, string | undefined> = {
    run: w.runs.find((r) => r.kind === "build")?.id,
    research: w.runs.find((r) => r.kind === "research")?.id,
    idea: w.ideas.find((i) => i.status === "verdict" || i.status === "decided")?.id,
    researching: w.ideas.find((i) => i.status === "researching")?.id,
    employee: w.employees.find((e) => e.kind === "employee" && e.status !== "released")?.id,
    hire: w.hires[0]?.id,
  };
  const out: string[] = [];
  for (const r of routes) {
    if (r === "{apps}") out.push(...w.apps.map((a) => `/apps/${a.id}`));
    else if (!/\{(\w+)\}/.test(r)) out.push(r);
    else {
      const filled = r.replace(/\{(\w+)\}/g, (_m, k: string) => pick[k] ?? "");
      if (!filled.endsWith("/")) out.push(filled);
    }
  }
  return [...new Set(out)];
}

/** The identities a screen holds: on the page and in what opens on it, and in its frame. */
async function keysAt(s: Sweeper, route: string, persona?: string) {
  await s.goto(route, persona);
  const list = await s.controlsNow();
  return { page: new Set(list.filter((c) => c.area !== "frame").map((c) => s.key(c))), frame: new Set(list.filter((c) => c.area === "frame").map((c) => s.key(c))) };
}

/** A route with its ids taken out: the screen it is, whatever it shows. */
const screenOf = (route: string) => route.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/g, "{id}");

for (const size of SIZES) {
  test.describe(`controls at ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch, isMobile: size.touch && size.width < 768, deviceScaleFactor: size.touch ? 2 : 1 });
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(installSweep);
    });

    // The Owner of the busy default world, every screen: every control pressed. A screen other than home presses only
    // the parts of the frame home does not hold.
    for (const route of ROUTES) {
      test(`owner · default · ${route}`, async ({ page }, info) => {
        test.setTimeout(900_000);
        const id = new Identity();
        const s = new Sweeper(page, size, "owner", "default", id);
        await s.open();
        const cat = await page.evaluate(() => (window as unknown as { endgameDemo: Demo }).endgameDemo.catalogue());
        const routes = expand(cat, [route]);
        const home = route === "/" ? new Set<string>() : (await keysAt(s, "/")).frame;
        const known = new Set<string>();
        for (const r of routes) await s.pressAll(r, known, home);
        const text = report(s.findings, info, s.presses);
        expect(s.findings, `\n${text}`).toEqual([]);
      });
    }

    // Every other persona, every screen it reaches: what the Owner's same screen does not hold, pressed.
    for (const persona of PERSONAS) {
      test(`${persona} · default · every screen`, async ({ page }, info) => {
        test.setTimeout(1_200_000);
        const id = new Identity();
        const s = new Sweeper(page, size, persona, "default", id);
        await s.open();
        const routes = expand(await page.evaluate(() => (window as unknown as { endgameDemo: Demo }).endgameDemo.catalogue()));
        const ownerHome = await keysAt(s, "/", "owner");
        const home = await keysAt(s, "/", persona);
        const landedOn = new Set<string>();
        for (const r of routes) {
          const owner = await keysAt(s, r, "owner");
          await s.goto(r, persona);
          // A persona sent away from a screen it cannot see is swept once, where it lands.
          const landed = await page.evaluate(() => (location.hash.startsWith("#/") ? location.hash.slice(1) : "/"));
          if (landed !== r && landedOn.has(landed)) continue;
          landedOn.add(landed);
          await s.pressAll(r, new Set([...owner.page, ...owner.frame]), r === "/" ? ownerHome.frame : new Set([...home.frame, ...ownerHome.frame]));
        }
        const text = report(s.findings, info, s.presses);
        expect(s.findings, `\n${text}`).toEqual([]);
      });
    }

    // Every scenario in the registry, at its own start route as its own persona: what the default world's same screen
    // does not hold, nor a scenario before it in this slice on the same screen. Slices hold whole screens.
    for (let slice = 0; slice < SLICES; slice++) {
      test(`scenarios · slice ${slice + 1} of ${SLICES}`, async ({ page }, info) => {
        test.setTimeout(1_500_000);
        const id = new Identity();
        const probe = new Sweeper(page, size, "owner", "default", id);
        await probe.open();
        const cat = await page.evaluate(() => (window as unknown as { endgameDemo: Demo }).endgameDemo.catalogue());
        const all = cat.scenarios.filter((sc) => sc.name !== "default").sort((a, b) => screenOf(a.route).localeCompare(screenOf(b.route)) || a.name.localeCompare(b.name));
        const per = Math.ceil(all.length / SLICES);
        const mine = all.slice(slice * per, (slice + 1) * per).filter((sc) => !process.env.SWEEP_SCENARIO || sc.name === process.env.SWEEP_SCENARIO);
        const ownerHome = await keysAt(probe, "/");
        const pressedOn = new Map<string, Set<string>>();
        const findings: Finding[] = [];
        let presses = 0;
        for (const sc of mine) {
          const persona = sc.persona ?? "owner";
          const screen = `${screenOf(sc.route)}|${persona}`;
          if (!pressedOn.has(screen)) {
            await probe.open();
            const base = await keysAt(probe, sc.route, persona);
            pressedOn.set(screen, new Set([...base.page, ...base.frame]));
          }
          const s = new Sweeper(page, size, persona, sc.name, id);
          await s.open();
          await s.pressAll(sc.route, pressedOn.get(screen) as Set<string>, ownerHome.frame);
          findings.push(...s.findings);
          presses += s.presses;
          s.dispose();
        }
        const text = report(findings, info, presses);
        expect(findings, `\n${text}`).toEqual([]);
      });
    }
  });
}
