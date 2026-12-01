import { useState } from "react";
import { FileText, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ConversationAttachment } from "@/store/types";
import { formatBytes, openAttachment, useAttachmentUrl, type DraftFile } from "./attachments";
import { Lightbox } from "./Lightbox";

/** How many chips show before the rest fold into "+n": two rows, whether two across or one. */
const SHOWN = { 1: 2, 2: 4 } as const;

/** A file's name as a stem that may be cut and an extension that never is: "budget-spre….csv" (conversation 17). */
function nameParts(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf(".");
  return dot > 0 && name.length - dot <= 6 ? { stem: name.slice(0, dot), ext: name.slice(dot) } : { stem: name, ext: "" };
}

/** Why a file is refused, in the chip's own words: its reason drops a leading "{name}: " or "{name} is …"; null when it is not. */
function refusalOf(f: DraftFile, imagesRefused: boolean): string | null {
  if (f.state === "failed") {
    const reason = f.problem ? f.problem.replace(new RegExp(`^${f.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(:\\s*| is )`), (_, sep: string) => (sep.trim() === "is" ? "Is " : "")) : null;
    return reason ? reason.charAt(0).toUpperCase() + reason.slice(1) : "Not added.";
  }
  return imagesRefused && f.kind === "image" ? "Can’t be read here" : null;
}

/**
 * The files waiting to go with a message. A refused file stands first, a whole row with its reason in full and nothing
 * over it, so several refusals stand together and none is ever sliced by the box under it (conversation 15). The rest sit
 * in an even grid — two across where the composer has room, one on a phone so a name keeps its words (conversation 16) —
 * every chip the same height, with its name (its stem cut, its extension kept), its size or progress, and a way to take
 * it off; an image shows itself. Past two rows the rest fold into "+n more", a cell like the others, so every file can
 * be seen and taken off before sending; opened, the grid scrolls inside a set height with a fade at its foot. A rule
 * sets the files apart from the text under them (conversation 18).
 */
export function DraftChips({ files, onRemove, imagesRefused = false, columns = 2 }: { files: DraftFile[]; onRemove: (key: string) => void; imagesRefused?: boolean; columns?: 1 | 2 }) {
  const [all, setAll] = useState(false);
  if (files.length === 0) return null;
  const refused = files.filter((f) => refusalOf(f, imagesRefused) !== null);
  const kept = files.filter((f) => refusalOf(f, imagesRefused) === null);
  const limit = SHOWN[columns];
  const shown = all || kept.length <= limit + 1 ? kept : kept.slice(0, limit);
  return (
    <div aria-label="Files to send" role="group" data-draft-chips={columns} className="flex flex-col gap-2 border-b px-3 pb-2.5 pt-3">
      {refused.length > 0 && (
        <ul aria-label="Files that cannot be sent" className="flex flex-col gap-2" data-refused-files="">
          {refused.map((f) => (
            <DraftChip key={f.key} file={f} why={refusalOf(f, imagesRefused)} onRemove={onRemove} />
          ))}
        </ul>
      )}
      {kept.length > 0 && (
        <ul aria-label="Files ready to send" className={cn("grid gap-2", columns === 2 ? "grid-cols-2" : "grid-cols-1", all && "fade-b max-h-48 overflow-y-auto overscroll-contain pb-3 max-sm:max-h-36")}>
          {shown.map((f) => (
            <DraftChip key={f.key} file={f} why={null} onRemove={onRemove} />
          ))}
          {kept.length > shown.length && (
            // A quiet link, lighter than the files it stands for, never the look of the main action (conversation 38).
            <li className="flex items-center">
              <button type="button" onClick={() => setAll(true)} aria-label={`Show ${kept.length - shown.length} more files`} className="flex min-h-touch items-center rounded-xs px-2 text-sm font-semibold text-primary-link hover:text-primary-hover">
                +{kept.length - shown.length} more
              </button>
            </li>
          )}
          {all && kept.length > limit + 1 && (
            <li className="col-span-full">
              <button type="button" onClick={() => setAll(false)} className="flex min-h-touch items-center rounded-xs px-2 text-sm font-semibold text-primary-link hover:text-primary-hover">
                Fewer
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function DraftChip({ file: f, why, onRemove }: { file: DraftFile; why: string | null; onRemove: (key: string) => void }) {
  const refused = why !== null;
  const { stem, ext } = nameParts(f.name);
  return (
    <li
      data-attachment-chip={f.state}
      data-refused={refused || undefined}
      className={cn("flex min-w-chip-draft items-center gap-2 rounded-xs border py-1 pl-1 pr-0.5 text-sm", refused ? "items-start border-attention-line bg-attention-tint text-attention-text" : "bg-surface text-ink")}
    >
      <Thumb preview={f.preview} kind={f.kind} uploading={f.state === "uploading"} failed={refused} name={f.name} />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="flex min-w-0 font-medium" title={f.name}>
          <span className="truncate">{stem}</span>
          {ext && <span className="shrink-0">{ext}</span>}
        </span>
        {why ? (
          <span role={f.state === "failed" ? "alert" : undefined} className="text-xs text-attention-text">
            {why}
          </span>
        ) : (
          <span className="whitespace-nowrap text-xs text-ink-muted">{f.state === "uploading" ? "Adding…" : formatBytes(f.bytes)}</span>
        )}
      </span>
      <button type="button" onClick={() => onRemove(f.key)} aria-label={`Take off ${f.name}`} title={`Take off ${f.name}`} className="flex size-8 shrink-0 touch:min-h-touch touch:min-w-touch items-center justify-center rounded-xs text-ink-muted hover:bg-ground hover:text-ink">
        <X aria-hidden className="size-4" />
      </button>
    </li>
  );
}

function Thumb({ preview, kind, uploading, failed, name }: { preview: string | null; kind: DraftFile["kind"]; uploading: boolean; failed: boolean; name: string }) {
  // A picture waiting to go opens large, as one in the thread does, so it can be checked before it is sent (conversation 40).
  const [from, setFrom] = useState<HTMLElement | null>(null);
  if (preview && kind === "image" && !failed)
    return (
      <>
        <button type="button" onClick={(e) => setFrom(e.currentTarget)} aria-label={`See ${name} larger`} title={`See ${name} larger`} data-draft-preview="" className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-xxs hover:ring-2 hover:ring-primary-line">
          <img src={preview} alt="" className="size-full object-cover" />
          {uploading && (
            <span className="absolute inset-0 flex items-center justify-center bg-surface/70">
              <LoaderCircle aria-hidden className="size-4 animate-spin text-primary motion-reduce:animate-none" />
            </span>
          )}
        </button>
        {from && <Lightbox url={preview} name={name} from={from} onClose={() => setFrom(null)} />}
      </>
    );
  return (
    <span className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-xxs bg-ground">
      {preview && kind === "image" ? <img src={preview} alt="" className="size-full object-cover" /> : failed ? <TriangleAlert aria-hidden className="size-4" /> : <FileText aria-hidden className="size-4 text-ink-muted" />}
      {uploading && (
        <span className="absolute inset-0 flex items-center justify-center bg-surface/70">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-primary motion-reduce:animate-none" />
        </span>
      )}
    </span>
  );
}

/** The files a message carried, in the thread: one wrapping row, pictures at their own shape, the rest as chips; each opens. */
export function SentAttachments({ files, align = "end" }: { files: ConversationAttachment[]; align?: "start" | "end" }) {
  if (files.length === 0) return null;
  const images = files.filter((f) => f.kind === "image");
  const others = files.filter((f) => f.kind !== "image");
  // One compact block the width of one picture (conversation 21): a single picture at its own shape; several, square
  // thumbnails two across; then the files as one even list, every row the block's width — never a ragged stack.
  const grid = images.length > 1;
  return (
    <ul data-sent-attachments="" aria-label="Files sent" className={cn("grid w-sent max-w-full gap-1.5", grid ? "grid-cols-2" : "grid-cols-1", align === "end" ? "self-end" : "self-start")}>
      {images.map((f) => (
        <li key={f.id} className="min-w-0">
          <SentImage file={f} square={grid} />
        </li>
      ))}
      {others.map((f) => (
        <li key={f.id} className="col-span-full min-w-0">
          <SentFile file={f} />
        </li>
      ))}
    </ul>
  );
}

/**
 * A picture sent in the thread: a framed thumbnail up to 240 px wide at its own shape, so what the reply talks about can
 * be seen (real-stack 13); pressed, it opens large in the pane ({@link Lightbox}).
 */
function SentImage({ file, square = false }: { file: ConversationAttachment; square?: boolean }) {
  const { url, failed } = useAttachmentUrl(file.id);
  // The thumbnail it opened from, while the picture is open large: the lightbox is laid over the pane that holds it.
  const [from, setFrom] = useState<HTMLElement | null>(null);
  return (
    <>
      {/* A link to the picture itself (a new tab, where script is off); pressed, it opens large in the pane. */}
      <a
        href={url ?? undefined}
        target="_blank"
        rel="noopener"
        onClick={(e) => {
          if (!url) return;
          e.preventDefault();
          setFrom(e.currentTarget);
        }}
        aria-label={`See ${file.name} larger`}
        title={file.name}
        data-sent-image=""
        className={cn("flex w-full items-center justify-center overflow-hidden rounded-xs border border-border-strong bg-ground text-ink-muted shadow-card hover:border-primary", square ? "aspect-square" : "min-w-thumb", !url && !square && "h-thumb")}
      >
        {url ? <img src={url} alt={file.name} className={square ? "size-full object-cover" : "max-h-48 w-full object-contain"} /> : failed ? <TriangleAlert aria-hidden className="size-4" /> : <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
      </a>
      {from && url && <Lightbox url={url} name={file.name} from={from} onClose={() => setFrom(null)} />}
    </>
  );
}

function SentFile({ file }: { file: ConversationAttachment }) {
  const [problem, setProblem] = useState<string | null>(null);
  const detail = file.kind === "pdf" && file.pages ? `PDF, ${file.pages} ${file.pages === 1 ? "page" : "pages"}` : file.kind === "pdf" ? "PDF" : formatBytes(file.bytes);
  return (
    <button
      type="button"
      onClick={() => void openAttachment(file.id).then(setProblem)}
      className="flex h-thumb w-full items-center gap-2 rounded-xs border bg-surface pl-2 pr-3 text-left text-sm text-ink hover:bg-ground"
      title={problem ?? `Open ${file.name}`}
    >
      <FileText aria-hidden className="size-4 shrink-0 text-primary" />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        {/* Its stem cut, its extension kept, tight against it, as in the tray (conversation 39 of round five). */}
        <span className="flex min-w-0 max-w-chip font-medium">
          <span className="truncate">{nameParts(file.name).stem}</span>
          <span className="shrink-0">{nameParts(file.name).ext}</span>
        </span>
        <span className={cn("text-xs", problem ? "text-attention-text" : "text-ink-muted")}>{problem ?? detail}</span>
      </span>
    </button>
  );
}
