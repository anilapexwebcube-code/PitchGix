"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import { guessMapping, isFinderExport, mapRows, type Mapping } from "@/lib/import-map";
import { Badge, Button, Card, Field, Input, Notice, Select, Table, Td, Th, buttonClass } from "@/components/ui";
import { importChunk } from "../actions";
import { toast } from "@/components/toast";
import { Icon, InlineIcon } from "@/components/icons";

type Parsed = { fileName: string; headers: string[]; rows: Record<string, string>[] };
const CHUNK = 500;

// the finder writes a leading tab before values starting with = + - @ (CSV formula guard)
const clean = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v)).replace(/^\t/, "").trim();

async function parseFile(file: File): Promise<Parsed> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/universal-single-thread");
    const data = (await readSheet(file)) as unknown[][];
    const headers = (data[0] || []).map((h, i) => clean(h) || `Column ${i + 1}`);
    const rows = data.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, clean(r[i])])));
    return { fileName: file.name, headers, rows };
  }
  if (!/\.(csv|txt)$/i.test(file.name)) throw new Error("Use a .csv or .xlsx file.");
  const text = (await file.text()).replace(/^﻿/, "");
  const res = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
  if (res.errors.length && !res.data.length) throw new Error("Could not read the CSV: " + res.errors[0].message);
  const headers = (res.meta.fields || []).filter(Boolean);
  return { fileName: file.name, headers, rows: res.data.map((r) => Object.fromEntries(headers.map((h) => [h, clean(r[h])]))) };
}

export function ImportWizard({ lists }: { lists: { id: string; name: string }[] }) {
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [error, setError] = useState("");
  const [listChoice, setListChoice] = useState("__new");
  const [newList, setNewList] = useState("");
  const [tags, setTags] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ created: number; updated: number; suppressed: number; noMailServer: number; listId?: string; noEmail: number; duplicates: number } | null>(null);
  const [drag, setDrag] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(""); setResult(null);
    try {
      if (file.size > 30 * 1024 * 1024) throw new Error("File is larger than 30 MB - split it first.");
      const p = await parseFile(file);
      if (!p.rows.length) throw new Error("The file has no data rows.");
      setParsed(p);
      setMapping(guessMapping(p.headers));
      setNewList(p.fileName.replace(/\.(csv|xlsx|txt)$/i, ""));
    } catch (e) {
      setError((e as Error).message);
      toast.error((e as Error).message, "Could not read the file");
    }
  }

  const mapped = useMemo(() => (parsed && mapping ? mapRows(parsed.headers, parsed.rows, mapping) : null), [parsed, mapping]);
  const set = <K extends keyof Mapping>(k: K, v: Mapping[K]) => setMapping((m) => (m ? { ...m, [k]: v } : m));

  async function runImport() {
    if (!mapped || !mapping) return;
    setError(""); setResult(null);
    const total = mapped.rows.length;
    let listId = listChoice !== "__new" && listChoice !== "__none" ? listChoice : undefined;
    const sum = { created: 0, updated: 0, suppressed: 0, noMailServer: 0 };
    setProgress({ done: 0, total });
    for (let i = 0; i < total; i += CHUNK) {
      const res = await importChunk({
        rows: mapped.rows.slice(i, i + CHUNK), listId,
        newListName: !listId && listChoice === "__new" ? newList || "Imported contacts" : undefined,
        tags: tags.split(",").map((x) => x.trim()).filter(Boolean), source: isFinderExport(parsed!.headers) ? "contact-finder" : "import",
      });
      if (!res.ok) { setError(`Stopped at row ${i + 1}: ${res.error}`); toast.error(`Stopped at row ${i + 1}: ${res.error}`, "Import stopped"); setProgress(null); return; }
      listId = res.listId || listId;
      sum.created += res.created; sum.updated += res.updated; sum.suppressed += res.suppressed; sum.noMailServer += res.noMailServer;
      setProgress({ done: Math.min(total, i + CHUNK), total });
    }
    setProgress(null);
    setResult({ ...sum, listId, noEmail: mapped.noEmail, duplicates: mapped.duplicates });
    toast.success(`${sum.created} new, ${sum.updated} already existed.`, "Import finished");
    if (sum.noMailServer > 0) toast.warning(`${sum.noMailServer} contacts have no mail server on their domain and were marked invalid.`);
  }

  if (result) {
    return (
      <Card title="Import finished">
        <ul className="space-y-1 text-sm text-slate-700">
          <li><strong>{result.created}</strong> new contacts</li>
          <li><strong>{result.updated}</strong> already existed (only their empty fields were filled)</li>
          <li><strong>{result.noEmail}</strong> rows skipped - no valid email in the chosen columns</li>
          <li><strong>{result.duplicates}</strong> duplicate emails inside the file skipped</li>
          {result.noMailServer > 0 && <li className="text-amber-700"><strong>{result.noMailServer}</strong> have no mail server on their domain - marked invalid and will not be emailed</li>}
          {result.suppressed > 0 && <li className="text-amber-700"><strong>{result.suppressed}</strong> are on the do-not-contact list and will never be emailed</li>}
        </ul>
        <div className="mt-5 flex gap-2">
          {result.listId && <Link href={`/contacts?list=${result.listId}`} className={buttonClass("primary")}>Open the list</Link>}
          <Link href="/campaigns/new" className={buttonClass("secondary")}>Start a campaign</Link>
          <Button variant="ghost" onClick={() => { setParsed(null); setMapping(null); setResult(null); }}>Import another file</Button>
        </div>
      </Card>
    );
  }

  if (!parsed || !mapping || !mapped) {
    return (
      <Card>
        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files[0]); }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-14 text-center transition ${drag ? "border-brand-500 bg-brand-50" : "border-slate-300 hover:border-slate-400"}`}>
          <Icon name="upload" size={30} className="text-brand-700" />
          <span className="mt-2 text-sm font-semibold text-slate-800">Drop a .csv or .xlsx file, or click to choose</span>
          <span className="mt-1 max-w-md text-xs text-slate-500">
            From Contact Details Finder: turn on the <b>Best email</b> (and <b>Emails</b>) export columns first - by default it exports only the Domain column.
          </span>
          <input type="file" accept=".csv,.xlsx,.txt" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        {error && <div className="mt-4"><Notice tone="red">{error}</Notice></div>}
      </Card>
    );
  }

  const finder = isFinderExport(parsed.headers);
  const opts = ["", ...parsed.headers];
  const fieldSel = (k: "firstName" | "lastName" | "fullName" | "domain" | "website" | "company" | "contactPage" | "phone" | "notes", label: string) => (
    <Field label={label}>
      <Select value={mapping[k]} onChange={(e) => set(k, e.target.value)}>{opts.map((o) => <option key={o} value={o}>{o || "- not used -"}</option>)}</Select>
    </Field>
  );
  const toggleEmailCol = (h: string) =>
    set("emailColumns", mapping.emailColumns.includes(h) ? mapping.emailColumns.filter((x) => x !== h) : [...mapping.emailColumns, h]);

  return (
    <div className="space-y-6">
      <Card title={<span className="flex items-center gap-2">{parsed.fileName} {finder && <Badge tone="violet">Contact Details Finder export</Badge>}</span>}
        description={`${parsed.rows.length} rows · ${parsed.headers.length} columns`}
        actions={<Button variant="ghost" size="sm" onClick={() => { setParsed(null); setMapping(null); }}>Choose another file</Button>}>
        <div className="space-y-5">
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">Email columns <span className="font-normal text-slate-500">(in priority order - click to add / remove)</span></p>
            <div className="flex flex-wrap gap-2">
              {parsed.headers.map((h) => {
                const i = mapping.emailColumns.indexOf(h);
                return (
                  <button key={h} type="button" onClick={() => toggleEmailCol(h)}
                    className={`rounded-full border px-3 py-1 text-xs ${i >= 0 ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
                    {i >= 0 && <b className="mr-1">{i + 1}.</b>}{h}
                  </button>
                );
              })}
            </div>
            {!mapping.emailColumns.length && <p className="mt-2 text-xs text-red-600">Pick at least one column that contains email addresses.</p>}
            <div className="mt-3 flex flex-wrap gap-6 text-sm">
              <label className="flex items-center gap-2"><input type="radio" checked={mapping.emailMode === "first"} onChange={() => set("emailMode", "first")} /> One contact per row (first email found - recommended)</label>
              <label className="flex items-center gap-2"><input type="radio" checked={mapping.emailMode === "all"} onChange={() => set("emailMode", "all")} /> Every email in those columns</label>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {fieldSel("firstName", "First name")}{fieldSel("lastName", "Last name")}{fieldSel("fullName", "Full name (split into first / last)")}
            {fieldSel("domain", "Domain")}{fieldSel("website", "Website")}{fieldSel("company", "Company / site name")}
            {fieldSel("contactPage", "Contact page")}{fieldSel("phone", "Phone")}{fieldSel("notes", "Notes")}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={mapping.guessNames} onChange={(e) => set("guessNames", e.target.checked)} />
              <span><b className="font-medium text-slate-800">Guess first name from the email</b><span className="block text-xs text-slate-500">john.smith@site.com <InlineIcon name="arrowRight" /><span className="sr-only">gives</span> John. Role addresses (info@, editor@ …) stay empty. Only used when no name column has a value.</span></span></label>
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={mapping.keepOthersAsCustom} onChange={(e) => set("keepOthersAsCustom", e.target.checked)} />
              <span><b className="font-medium text-slate-800">Keep all other columns as custom fields</b><span className="block text-xs text-slate-500">Usable in templates, e.g. {"{{pages_scanned}}"}.</span></span></label>
          </div>
        </div>
      </Card>

      <Card title="Preview" description={`${mapped.rows.length} contacts will be imported · ${mapped.noEmail} rows without a valid email · ${mapped.duplicates} duplicates in the file`} padded={false}>
        <Table>
          <thead><tr><Th>Email</Th><Th>Name</Th><Th>Domain</Th><Th>Company</Th><Th>Contact page</Th></tr></thead>
          <tbody>
            {mapped.rows.slice(0, 8).map((r) => (
              <tr key={r.email}><Td className="font-medium text-slate-900">{r.email}</Td><Td>{[r.firstName, r.lastName].filter(Boolean).join(" ") || <span className="text-slate-400">-</span>}</Td><Td>{r.domain}</Td><Td>{r.company || "-"}</Td><Td className="max-w-48 truncate">{r.contactPage || "-"}</Td></tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <Card title="Save to">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="List">
            <Select value={listChoice} onChange={(e) => setListChoice(e.target.value)}>
              <option value="__new">+ New list</option>
              <option value="__none">No list</option>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </Select>
          </Field>
          {listChoice === "__new" && <Field label="New list name"><Input value={newList} onChange={(e) => setNewList(e.target.value)} /></Field>}
          <Field label="Tags (optional)" hint="Comma separated, e.g. tech, high-DA"><Input value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
        </div>
        <div className="mt-5 flex items-center gap-4">
          <Button onClick={runImport} disabled={!!progress || !mapped.rows.length}>{progress ? "Importing…" : `Import ${mapped.rows.length} contacts`}</Button>
          {progress && (
            <div className="flex-1">
              <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-btn transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
              <p className="mt-1 text-xs text-slate-500">{progress.done} / {progress.total}</p>
            </div>
          )}
        </div>
        {error && <div className="mt-4"><Notice tone="red">{error}</Notice></div>}
      </Card>
    </div>
  );
}
