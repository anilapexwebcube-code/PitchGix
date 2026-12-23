"use client";
// Customers from a CSV or Excel file: read in the browser, every row checked and shown, then added.
import { useState } from "react";
import Papa from "papaparse";
import { Badge, Button, Table, Td, Th, cx } from "@/components/ui";
import { ShimmerText } from "@/components/premium";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { readRows } from "@/lib/gmb/asks/rules";
import { IMPORT_CHUNK, IMPORT_MAX, type FileRow } from "@/lib/gmb/asks/types";
import { checkEmailsAction, importAction } from "@/app/(app)/gmb/get-reviews/actions";

const MAX_BYTES = 3_000_000, SHOWN = 8;
const clean = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).replace(/^\t/, "").trim();

async function parse(file: File): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  if (file.size > MAX_BYTES) throw new Error("This file is larger than 3 MB. Split it into smaller ones.");
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/universal-single-thread");
    const data = (await readSheet(file)) as unknown[][];
    const headers = (data[0] ?? []).map((h, i) => clean(h) || `Column ${i + 1}`);
    return { headers, rows: data.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, clean(r[i])]))) };
  }
  if (!/\.(csv|txt)$/i.test(file.name)) throw new Error("Use a .csv or .xlsx file.");
  const res = Papa.parse<Record<string, string>>((await file.text()).replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
  const headers = (res.meta.fields ?? []).filter(Boolean);
  return { headers, rows: res.data.map((r) => Object.fromEntries(headers.map((h) => [h, clean(r[h])]))) };
}
const chunks = <T,>(list: T[]) => Array.from({ length: Math.ceil(list.length / IMPORT_CHUNK) }, (_, i) => list.slice(i * IMPORT_CHUNK, (i + 1) * IMPORT_CHUNK));
const dayOf = (iso: string) => (iso ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso)) : "–");
type Checked = FileRow & { state: "ready" | "listed" | "problem"; why: string };

export function ImportCustomers({ clientId, timezone, onDone }: { clientId: string; timezone: string; onDone: () => void }) {
  const [file, setFile] = useState("");
  const [rows, setRows] = useState<Checked[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [drag, setDrag] = useState(false);
  const count = (s: Checked["state"]) => rows?.filter((r) => r.state === s).length ?? 0;
  const ready = count("ready");

  async function check(f: File | undefined) {
    if (!f) return;
    setError(""); setRows(null); setFile(f.name); setBusy("Checking the file…");
    try {
      const { headers, rows: raw } = await parse(f);
      if (!raw.length) throw new Error("There are no customers in this file.");
      if (raw.length > IMPORT_MAX) throw new Error(`A file can hold ${IMPORT_MAX.toLocaleString("en-US")} customers; this one has ${raw.length.toLocaleString("en-US")}. Split it.`);
      const read = readRows(headers, raw, timezone), listed = new Set<string>(), blocked = new Set<string>(), seen = new Set<string>();
      for (const part of chunks([...new Set(read.filter((r) => !r.error).map((r) => r.email))])) {
        const k = await checkEmailsAction(clientId, part);
        if (!k.ok) throw new Error(k.error);
        k.listed.forEach((e) => listed.add(e)); k.blocked.forEach((e) => blocked.add(e));
      }
      setRows(read.map((r) => {
        if (r.error) return { ...r, state: "problem", why: r.error };
        if (blocked.has(r.email)) return { ...r, state: "problem", why: "On the do-not-contact list." };
        if (listed.has(r.email)) return { ...r, state: "listed", why: "Already on the list." };
        if (seen.has(r.email)) return { ...r, state: "listed", why: "Twice in this file." };
        seen.add(r.email);
        return { ...r, state: "ready", why: "" };
      }));
    } catch (e) { setError((e as Error).message || "The file could not be read."); } finally { setBusy(""); }
  }
  async function add() {
    const list = rows!.filter((r) => r.state === "ready").map(({ name, email, phone, jobDate, timezone: tz }) => ({ name, email, phone, jobDate, timezone: tz }));
    let added = 0;
    try {
      for (const part of chunks(list)) {
        setBusy(`Adding ${added.toLocaleString("en-US")} of ${list.length.toLocaleString("en-US")}…`);
        const r = await importAction(clientId, part);
        if (!r.ok) throw new Error(r.error);
        added += r.added;
      }
      toast.success(`${added.toLocaleString("en-US")} ${added === 1 ? "customer" : "customers"} added.`);
      setRows(null); setFile("");
      onDone();
    } catch (e) { setError(`${added ? `${added} were added, then it stopped. ` : ""}${(e as Error).message || "Try again."}`); } finally { setBusy(""); }
  }

  const problems = rows ? [...rows].sort((a, b) => Number(b.state === "problem") - Number(a.state === "problem") || a.line - b.line) : [];
  return (
    <div className="space-y-4">
      <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) void check(e.dataTransfer.files[0]); }}
        className={cx("flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors focus-within:border-brand-500", drag ? "border-brand-500 bg-brand-50" : "border-slate-300 hover:border-brand-400")}>
        <input type="file" accept=".csv,.txt,.xlsx" disabled={!!busy} className="sr-only" onChange={(e) => { void check(e.target.files?.[0]); e.target.value = ""; }} />
        <Icon name="download" size={22} className="rotate-180 text-brand-600" />
        <span className="text-sm font-semibold text-slate-900">{file || "Choose a CSV or Excel file"}</span>
        <span className="text-xs text-slate-500">or drop it here · up to 5,000 customers, 3 MB</span>
      </label>
      <p className="text-xs leading-5 text-slate-500">The first line names the columns: <b className="font-semibold text-slate-700">name</b> (or first name and last name), <b className="font-semibold text-slate-700">email</b>, and if you have them <b className="font-semibold text-slate-700">phone</b> and <b className="font-semibold text-slate-700">job date</b>. An empty job date counts as today.</p>
      {busy && <p role="status" className="text-sm"><ShimmerText>{busy}</ShimmerText></p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {rows && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="green" dot>{ready.toLocaleString("en-US")} ready</Badge>
            {count("problem") > 0 && <Badge tone="red" dot>{count("problem")} with a problem</Badge>}
            {count("listed") > 0 && <Badge dot>{count("listed")} already listed</Badge>}
            <Button type="button" onClick={add} disabled={!!busy || !ready} className="ml-auto">{ready ? `Add ${ready.toLocaleString("en-US")} ${ready === 1 ? "customer" : "customers"}` : "Nothing to add"}</Button>
          </div>
          <div className="overflow-hidden rounded-xl border border-line">
            <Table>
              <thead><tr><Th>Line</Th><Th>Name</Th><Th>Email</Th><Th>Job date</Th><Th>Check</Th></tr></thead>
              <tbody>{problems.slice(0, SHOWN).map((r) => <tr key={r.line}><Td className="tabular-nums">{r.line}</Td><Td>{r.name || "–"}</Td><Td>{r.email || "–"}</Td><Td className="whitespace-nowrap">{dayOf(r.jobDate)}</Td><Td>{r.state === "ready" ? <span className="text-emerald-700 dark:text-emerald-300">Ready</span> : <span className={r.state === "problem" ? "text-red-700 dark:text-red-300" : "text-slate-500"}>{r.why}</span>}</Td></tr>)}</tbody>
            </Table>
          </div>
          {rows.length > SHOWN && <p className="text-xs text-slate-500">The first {SHOWN} of {rows.length.toLocaleString("en-US")} rows, problems on top. Check that the dates are the ones you meant.</p>}
        </>
      )}
    </div>
  );
}
