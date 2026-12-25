"use client";
// Files on a ticket: picking them for a new ticket and showing them on a ticket.
import { useRef, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { cx } from "@/components/ui";
import type { Attachment } from "./store";

const MAX_FILES = 5, MAX_MB = 5;
// no SVG or HTML: opened from here they could run a script inside the app
const TYPES = ["png", "jpg", "jpeg", "gif", "webp", "pdf", "txt", "csv", "doc", "docx", "xls", "xlsx"];
export const FILE_HINT = `Images, PDF, Word, Excel, CSV or text. Up to ${MAX_FILES} files, ${MAX_MB} MB each.`;

const sizeOf = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const isImage = (f: Attachment) => f.type.startsWith("image/");

/** Adds the picked files to `have`. A file that cannot be added is named in a message. */
function addFiles(have: Attachment[], picked: File[]): Attachment[] {
  const out = [...have], refused: string[] = [];
  for (const f of picked) {
    const why = !TYPES.includes(f.name.split(".").pop()?.toLowerCase() ?? "") ? "this type of file is not accepted"
      : f.size > MAX_MB * 1024 * 1024 ? `it is larger than ${MAX_MB} MB`
        : out.length >= MAX_FILES ? `a ticket takes ${MAX_FILES} files at most` : "";
    if (why) refused.push(`${f.name}: ${why}.`);
    else out.push({ id: crypto.randomUUID(), name: f.name, size: f.size, type: f.type, url: URL.createObjectURL(f) });
  }
  if (refused.length) toast.warning(refused.join(" "), "Not attached");
  return out;
}

/** A button that opens the file picker. */
export function FileButton({ files, onChange, className, children }: { files: Attachment[]; onChange: (f: Attachment[]) => void; className?: string; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" multiple hidden accept={TYPES.map((x) => `.${x}`).join(",")}
        onChange={(e) => { onChange(addFiles(files, [...(e.target.files ?? [])])); e.target.value = ""; }} />
      <button type="button" onClick={() => input.current?.click()} className={className}>{children}</button>
    </>
  );
}

/** The files waiting to be sent, each with a remove button. */
export function PickedFiles({ files, onChange, className }: { files: Attachment[]; onChange: (f: Attachment[]) => void; className?: string }) {
  if (!files.length) return null;
  const remove = (f: Attachment) => { if (f.url) URL.revokeObjectURL(f.url); onChange(files.filter((x) => x.id !== f.id)); };
  return (
    <ul className={cx("flex flex-wrap gap-2", className)}>
      {files.map((f) => (
        <li key={f.id} className="flex max-w-full items-center gap-2 rounded-lg border border-line bg-surface-2 py-1 pl-2.5 pr-1 text-xs text-slate-700">
          <Icon name={isImage(f) ? "image" : "templates"} size={14} className="text-slate-500" />
          <span className="min-w-0 truncate font-medium">{f.name}</span>
          <span className="shrink-0 text-slate-500">{sizeOf(f.size)}</span>
          <button type="button" onClick={() => remove(f)} aria-label={`Remove ${f.name}`} className="grid size-6 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-900">
            <Icon name="x" size={13} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The files on a ticket: pictures as a preview, others as a named chip. */
export function TicketFiles({ files }: { files: Attachment[] }) {
  const chip = "flex max-w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-slate-700";
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((f) => {
        const inside = <><Icon name={isImage(f) ? "image" : "templates"} size={14} className="text-slate-500" /><span className="min-w-0 truncate font-medium">{f.name}</span><span className="shrink-0 text-slate-500">{sizeOf(f.size)}</span></>;
        return (
          <li key={f.id} className="min-w-0 max-w-full">
            {f.url && isImage(f) ? (
              <a href={f.url} target="_blank" rel="noreferrer" title={`Open ${f.name}`} className="block overflow-hidden rounded-2xl border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element -- a file in this browser tab: there is nothing for the image optimizer to fetch */}
                <img src={f.url} alt={f.name} className="max-h-56 max-w-full object-contain" />
              </a>
            ) : f.url ? <a href={f.url} download={f.name} className={cx(chip, "hover:border-slate-400")}>{inside}</a> : <span className={chip}>{inside}</span>}
          </li>
        );
      })}
    </ul>
  );
}
