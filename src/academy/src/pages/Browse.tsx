import { useEffect, useRef, useState, type CSSProperties } from "react";
import { REACHES, ROLES, type Reach, type Role } from "../content/types.ts";
import { area, clientFlows, content, flow, flowsForReach, flowsForRole, isOperator, operatorFlows } from "../lib/data.ts";
import { REACH_BLURB, REACH_LABEL, ROLE_BLURB, ROLE_LABEL } from "../lib/labels.ts";
import { href } from "../lib/router.ts";
import { Blocks } from "../components/Blocks.tsx";
import { FlowList } from "../components/FlowList.tsx";
import { ListLayout } from "../components/ListLayout.tsx";
import { PageHeader, Tag, type Crumb } from "../components/PageHeader.tsx";
import { Page } from "../components/Shell.tsx";
import { NotFound } from "./NotFound.tsx";
import { count as plural } from "../lib/format.ts";
import { ui } from "../components/ui.ts";

const CLIENT_ROLES = ROLES.filter((r) => r !== "operator");

/**
 * One card for every "browse by" choice: how many flows as a figure, the name, what it covers, and —
 * the same in all three sections, so sibling cards read alike; a row's cards stretch to one height.
 * On a phone a compact row (round seven, academy 26: eighteen full cards made a 4,200 px stack): the
 * name with its count beside it, and what it covers on two lines under them.
 */
function ChoiceCard({ to, count, title, blurb, tag }: { to: string; count: number; title: string; blurb: string; tag?: string }) {
  return (
    <a href={href(to)} className="group flex h-full flex-col rounded-lg border bg-surface px-4 py-3.5 shadow-card transition-shadow hover:border-primary-line hover:shadow-raised sm:p-6">
      <span className="hidden items-start justify-between gap-3 sm:flex">
        <span className="flex items-baseline gap-1.5">
          <span className={`${ui.figure} text-3xl`}>{count}</span>
          <span className="text-sm text-ink-muted">{count === 1 ? "flow" : "flows"}</span>
        </span>
        {/* A tag sits on the count's line, so it never makes its card taller than its row's siblings. */}
        {tag && <Tag>{tag}</Tag>}
      </span>
      <span className="flex items-baseline justify-between gap-3 sm:mt-3 sm:block">
        <span className="min-w-0 font-display text-lg font-semibold text-ink group-hover:text-primary-link sm:text-xl">{title}</span>
        <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-ink-muted sm:hidden">{count} {count === 1 ? "flow" : "flows"}</span>
      </span>
      {tag && <span className="mt-1.5 sm:hidden"><Tag>{tag}</Tag></span>}
      <span className="mt-1 line-clamp-2 text-sm text-ink-muted sm:mt-1.5 sm:line-clamp-none">{blurb}</span>
    </a>
  );
}

/**
 * Every section's cards on one grid per width, chosen for the page (`cols`): the client academy's
 * five areas and five routes fill a row of five on a wide screen, the handbook's four a row of four.
 * Every section stands on the same columns (`.choice-grid`, index.css).
 */
const grid = (cols: 4 | 5) => `choice-grid mt-5 ${cols === 5 ? "choice-grid-5" : "choice-grid-4"}`;

/**
 * Where the first card of a short last row starts, per width (the tracks of `.choice-grid`, index.css): its row centred
 * under the full rows above it. `cols` is the page's grid (4 or 5 on a wide screen); a card that leads no short row gets none.
 */
function choiceLead(index: number, count: number, cols: 4 | 5): CSSProperties | undefined {
  const tiers: [string, number][] = [["sm", 2], ["lg", cols === 5 ? 3 : 4], ...(cols === 5 ? [["2xl", 5] as [string, number]] : [])];
  const out: Record<string, number> = {};
  for (const [tier, c] of tiers) {
    const rest = count % c;
    if (rest && index === count - rest) out[`--lead-${tier}`] = c - rest + 1;
  }
  return Object.keys(out).length ? (out as CSSProperties) : undefined;
}

export function Browse({ operator = false }: { operator?: boolean }) {
  const pool = operator ? operatorFlows : clientFlows;
  const roles = (operator ? ROLES : CLIENT_ROLES).filter((r) => flowsForRole(r, operator).length);
  const reaches = REACHES.filter((r) => flowsForReach(r, operator).length);
  const prefix = operator ? "/operator" : "";
  const areas = content.areas.filter((a) => pool.some((f) => f.area === a.id));
  const frostaura = operatorFlows.length;
  const cols = operator ? 4 : 5;
  return (
    <Page>
      <PageHeader
        crumbs={operator ? [{ label: "Operator handbook", to: "/operator" }, { label: "Browse" }] : undefined}
        eyebrow="Browse"
        title={operator ? "The handbook, three ways" : "Every flow, three ways"}
        lede="By the part of the product it lives in, by who you are, or by how you reach it."
      />

      <h2 className="mt-12 font-display text-2xl font-semibold text-ink">By area</h2>
      <ul className={grid(cols)} data-testid="choice-grid">
        {areas.map((a, i) => (
          <li key={a.id} style={choiceLead(i, areas.length, cols)}>
            <ChoiceCard to={`${prefix}/area/${a.id}`} count={pool.filter((f) => f.area === a.id).length} title={a.title} blurb={a.summary} />
          </li>
        ))}
      </ul>

      <h2 className="mt-12 font-display text-2xl font-semibold text-ink">By who you are</h2>
      <ul className={grid(cols)} data-testid="choice-grid">
        {roles.map((r, i) => (
          <li key={r} style={choiceLead(i, roles.length + (operator ? 0 : 1), cols)}>
            <ChoiceCard to={`${prefix}/who/${r}`} count={flowsForRole(r, operator).length} title={ROLE_LABEL[r]} blurb={ROLE_BLURB[r]} />
          </li>
        ))}
        {!operator && (
          // Operators and host administrators are FrostAura's own: one card, to the separate handbook.
          <li style={choiceLead(roles.length, roles.length + 1, cols)}>
            <ChoiceCard to="/operator" count={frostaura} title={`${ROLE_LABEL.operator} and ${ROLE_LABEL["host-admin"].toLowerCase()}`} blurb="FrostAura's own: God mode and running the platform, taught in the separate operator handbook." tag="FrostAura only" />
          </li>
        )}
      </ul>

      <h2 className="mt-12 font-display text-2xl font-semibold text-ink">By how it is reached</h2>
      <ul className={grid(cols)} data-testid="choice-grid">
        {reaches.map((r, i) => (
          <li key={r} style={choiceLead(i, reaches.length, cols)}>
            <ChoiceCard to={`${prefix}/reach/${r}`} count={flowsForReach(r, operator).length} title={REACH_LABEL[r]} blurb={REACH_BLURB[r]} />
          </li>
        ))}
      </ul>
    </Page>
  );
}

/** The trail of a "browse by" page: Browse (or the handbook's Browse), then which way it is browsed. */
function trail(operator: boolean, by: string): Crumb[] {
  return operator ? [{ label: "Operator handbook", to: "/operator" }, { label: "Browse", to: "/operator/browse" }, { label: by }] : [{ label: "Browse", to: "/browse" }, { label: by }];
}

/** Which section is in view as the page scrolls: the index marks it. */
function useInView(ids: string[]): string | undefined {
  const [current, setCurrent] = useState<string | undefined>(ids[0]);
  const key = ids.join(",");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        const first = key.split(",").find((id) => seen.get(id));
        if (first) setCurrent(first);
      },
      { rootMargin: "-130px 0px -55% 0px" },
    );
    for (const id of key.split(",")) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [key]);
  return current;
}

type Section = { id: string; title: string };

const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

/** The sections as a column beside the list, on a wide screen. */
function SectionRail({ sections, current }: { sections: Section[]; current?: string }) {
  return (
    <nav aria-label="Sections" className="mt-8 hidden border-l lg:block">
      <ul className="space-y-0.5">
        {sections.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              aria-current={current === s.id ? "location" : undefined}
              onClick={() => jump(s.id)}
              className={`-ml-px block w-full border-l-2 py-1.5 pl-4 pr-2 text-left text-sm transition-colors ${current === s.id ? "border-primary font-medium text-primary-link" : "border-transparent text-ink-body hover:border-border-strong hover:text-ink"}`}
            >
              {s.title}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The sections as a row of chips that sticks under the site header and scrolls sideways, below a wide
 * screen: a long list keeps a way to jump, and the chip of the section in view is marked and kept in view.
 */
function SectionChips({ sections, current }: { sections: Section[]; current?: string }) {
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = row.current;
    const chip = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !chip) return;
    const left = chip.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + chip.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollTo({ left: Math.max(0, left - 16), behavior: "smooth" });
  }, [current]);
  return (
    <nav aria-label="Sections, small screens" className="sticky top-header-sm z-20 -mx-4 mb-6 border-b bg-surface/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 md:top-header short:top-header-short lg:hidden">
      {/* A row that scrolls sideways says so: its far end fades into the bar, and the last chip can scroll clear of the fade. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-surface" />
      <ul ref={row} className="flex gap-2 overflow-x-auto pr-10">
        {sections.map((s) => (
          <li key={s.id} className="shrink-0">
            <button
              type="button"
              aria-current={current === s.id ? "location" : undefined}
              onClick={() => jump(s.id)}
              className={`inline-flex min-h-10 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors touch:min-h-touch ${current === s.id ? "border-primary bg-primary-tint text-primary-link" : "bg-surface text-ink-body hover:bg-ground"}`}
            >
              {s.title}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function AreaPage({ id, operator = false }: { id: string; operator?: boolean }) {
  const a = area(id);
  const keep = (fid: string) => {
    const f = flow(fid);
    return !!f && f.id === fid && isOperator(f) === operator;
  };
  const sections = a ? a.sections.filter((s) => s.flows.some(keep)) : [];
  const current = useInView(sections.map((s) => s.id));
  if (!a) return <NotFound />;
  const count = sections.reduce((n, s) => n + s.flows.filter(keep).length, 0);
  return (
    <ListLayout
      crumbs={trail(operator, "By area")}
      title={a.title}
      lede={a.summary}
      meta={`${plural(count, "flow")} in ${plural(sections.length, "section")}`}
      aside={<SectionRail sections={sections} current={current} />}
      bar={sections.length > 1 ? <SectionChips sections={sections} current={current} /> : undefined}
    >
      <div className="space-y-12">
        {sections.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-32 lg:scroll-mt-24">
            <h2 id={`${s.id}-h`} className="font-display text-2xl font-semibold text-ink">{s.title}</h2>
            {s.intro.length > 0 && <div className="mt-2 max-w-read text-sm"><Blocks blocks={s.intro} tone="muted" /></div>}
            <div className="mt-5"><FlowList flows={s.flows.filter(keep).flatMap((fid) => flow(fid) ?? [])} /></div>
          </section>
        ))}
      </div>
    </ListLayout>
  );
}

export function RolePage({ role, operator = false }: { role: string; operator?: boolean }) {
  if (!(ROLES as readonly string[]).includes(role) || (!operator && role === "operator")) return <NotFound />;
  const r = role as Role;
  const flows = flowsForRole(r, operator);
  return (
    <ListLayout crumbs={trail(operator, "By who you are")} title={ROLE_LABEL[r]} lede={ROLE_BLURB[r]} meta={plural(flows.length, "flow")}>
      <FlowList flows={flows} />
    </ListLayout>
  );
}

export function ReachPage({ reach, operator = false }: { reach: string; operator?: boolean }) {
  if (!(REACHES as readonly string[]).includes(reach)) return <NotFound />;
  const r = reach as Reach;
  const flows = flowsForReach(r, operator);
  return (
    <ListLayout crumbs={trail(operator, "By how it is reached")} title={REACH_LABEL[r]} lede={REACH_BLURB[r]} meta={plural(flows.length, "flow")}>
      <FlowList flows={flows} hideReach />
    </ListLayout>
  );
}
