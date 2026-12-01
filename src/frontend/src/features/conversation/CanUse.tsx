import type { ReactNode } from "react";
import { Ban, Bot, Check, Globe, Paperclip, Play, Sparkles, UserRound } from "lucide-react";
import { Link } from "@/components/Link";
import { Icon } from "@/components/Icon";
import type { IconName } from "@/components/iconNames";
import { timeAgo } from "@/lib/format";
import { plainOrNull } from "@/lib/plain";
import { paths } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store";
import type { ConversationCapabilities, MessageNarrowing } from "@/store/types";
import { serviceLabel, tierLabel, toolLabel } from "../workforce/workforceModel";
import { limitsSentence } from "./attachments";

/**
 * "What it can use here" (ARCH-012): who answers at this level and how strongly it thinks, the
 * tools it may use (in the hire page's words), the work it can start, the skills the builders here
 * load, the services the apps here have, web search under the autonomy rules, and the
 * organisation's AI assistants — all read from the control plane. The two narrowings for one
 * message sit at its foot; nothing here can widen what the rules allow.
 */
export function CanUse({ caps, who, narrow, onNarrow, scope }: { caps: ConversationCapabilities; who: string; narrow: MessageNarrowing; onNarrow: (n: MessageNarrowing) => void; scope: string }) {
  const mode = useAppSelector((s) => s.ui.mode);
  // What it uses to answer; the tools that start work are listed with the work, and only where that work applies here.
  const using = caps.tools.filter((t) => !WORK_TOOLS.has(t));
  const search = caps.webSearch;
  // Every section is the same list of rows — a mark, a name, one line about it (conversation 21).
  return (
    <div data-can-use="" className="flex flex-col gap-4 text-sm">
      <Section title="Who answers">
        <Row icon={<UserRound />} name={caps.answerer.kind === "employee" ? `${caps.answerer.name ?? who}, ${caps.answerer.role?.toLowerCase() ?? "employee"}` : "Endgame’s assistant, for everything here"} about={tierLabel(caps.answerer.tier, mode)} />
      </Section>

      <Section title="It may">
        {using.map((t) => (
          <Row key={t} icon={<Check />} name={toolLabel(t, mode)} />
        ))}
        {search.available ? (
          <Row
            icon={search.rule === "may-not" ? <Ban /> : <Globe />}
            name="Search the web"
            about={
              <>
                {SEARCH[search.rule]}
                {search.setAtPath && (
                  <>
                    {" · "}
                    <Link href={paths.autonomy(scope)} className="font-semibold text-primary-link hover:text-primary-hover">
                      set by the autonomy rules
                    </Link>
                  </>
                )}
              </>
            }
          />
        ) : (
          <Row icon={<Ban />} name="Web search" about="It answers from what Endgame holds here; it does not search the web." />
        )}
      </Section>

      {caps.actions.length > 0 && (
        <Section title="Work it can start">
          {caps.actions.map((t) => (
            <Row key={t} icon={<Play />} name={toolLabel(t, mode)} about="Asks you first" />
          ))}
        </Section>
      )}

      {caps.skills.length > 0 && (
        <Section title="Skills the builders here use">
          {caps.skills.map((s) => (
            <Row key={s.name} icon={<Sparkles />} name={skillName(s.name)} about={mode === "technical" ? `${s.name}: ${s.trigger}` : plainOrNull(s.trigger)} />
          ))}
        </Section>
      )}

      {caps.apps > 0 && caps.services.length > 0 && (
        <Section title={caps.apps === 1 ? "Services the app here has" : `Services the ${caps.apps} apps here have`}>
          {caps.services.map((s) => (
            <Row key={s.id} icon={<Icon name={SERVICE_ICON[s.id]} className="size-4" />} name={serviceLabel(s.id, mode)} about={s.detail} />
          ))}
        </Section>
      )}

      <Section title={mode === "technical" ? "MCP access" : "AI assistants"}>
        {caps.assistants.length === 0 ? (
          <Row
            icon={<Bot />}
            name="None yet"
            about={
              <>
                No AI assistant has a key to this organisation.{" "}
                <Link href={paths.assistants()} className="font-semibold text-primary-link hover:text-primary-hover">
                  Give one access
                </Link>
              </>
            }
          />
        ) : (
          caps.assistants.map((a) => <Row key={a.id} icon={<Bot />} name={a.name} about={`${ROLE[a.role]} · ${a.lastUsedAt ? `used ${timeAgo(a.lastUsedAt)}` : "not used yet"}`} />)
        )}
      </Section>

      <Section title="Attaching files">
        <Row icon={<Paperclip />} name="Files and pictures" about={limitsSentence(caps.attachments)} />
      </Section>

      {(caps.narrowing.noWebSearch || caps.narrowing.answerOnly) && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-eyebrow font-semibold uppercase text-ink-muted">For this message only</h4>
          <div className="flex flex-col gap-1">
            {caps.narrowing.noWebSearch && <Toggle label="Don’t search the web" hint="It answers from what Endgame holds." on={!!narrow.noWebSearch} onChange={(v) => onNarrow({ ...narrow, noWebSearch: v })} />}
            {caps.narrowing.answerOnly && <Toggle label="Answer only: start no work" hint="It will not start, change or try anything again." on={!!narrow.answerOnly} onChange={(v) => onNarrow({ ...narrow, answerOnly: v })} />}
          </div>
        </section>
      )}
    </div>
  );
}

const WORK_TOOLS = new Set(["start_idea", "change_app", "try_again", "adjust_setting", "web_search"]);

const SEARCH: Record<ConversationCapabilities["webSearch"]["rule"], string> = { may: "It may", asks: "Asks you first", "may-not": "It may not" };

const ROLE: Record<ConversationCapabilities["assistants"][number]["role"], string> = { admin: "Admin", builder: "Builder", viewer: "Viewer" };

const SERVICE_ICON: Record<ConversationCapabilities["services"][number]["id"], IconName> = {
  identity: "private",
  models: "assistants",
  secrets: "secrets",
  email: "email",
  schedules: "schedules",
  webhooks: "incoming-data",
  telemetry: "health",
};

function skillName(name: string): string {
  const words = name.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h4 className="text-eyebrow font-semibold uppercase text-ink-muted">{title}</h4>
      <ul className="flex flex-col gap-2">{children}</ul>
    </section>
  );
}

/** One thing it can use: a quiet mark, its name, and one line about it under the name. */
function Row({ icon, name, about }: { icon: ReactNode; name: string; about?: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5" data-can-use-row="">
      <span aria-hidden className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-ink-muted [&>svg]:size-4">
        {icon}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-ink">{name}</span>
        {about && <span className="text-xs text-ink-muted">{about}</span>}
      </span>
    </li>
  );
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="relative flex min-h-touch cursor-pointer items-center gap-3 rounded-xs px-1 hover:bg-ground">
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary motion-reduce:transition-none", on ? "bg-primary" : "bg-border-strong")}>
        <span className={cn("absolute left-0.5 top-0.5 size-4 rounded-full bg-surface shadow-toggle transition-transform motion-reduce:transition-none", on && "translate-x-4")} />
      </span>
      <span className="flex flex-col">
        <span className="text-ink">{label}</span>
        <span className="text-xs text-ink-muted">{hint}</span>
      </span>
    </label>
  );
}
