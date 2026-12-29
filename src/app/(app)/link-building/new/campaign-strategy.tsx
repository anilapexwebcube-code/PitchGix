"use client";
// Step 2 of the campaign wizard: what is posted each month, where it links to and what it costs.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { useConfirm } from "@/components/confirm";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Icon, type IconName } from "@/components/icons";
import { Badge, Button, Field, Input, Notice, Select, Textarea, cx } from "@/components/ui";
import { MAX_NOTE, MAX_ORDER } from "@/lib/link-building/credit-plan";
import { requestCredits } from "../../credits/actions";
import { Err, Section, Tags, bad } from "./business-setup";
import { ANCHORS, KINDS, MAX_MONTHS, MODULES, MONTH_DAYS, RECOMMENDED_MIX, TOP_UPS, addLine, addMonth, addPage, anchorAdvice, blogLinks, campaignName, generateKeywords, liveLines, mixText, mixTotal, postingDays, removeMonth, removePage, splitAnchors, summarise, used, type ModuleKind, type ModuleLine, type Month, type Summary, type Target } from "@/lib/link-building/strategy-data";
import { useWizard } from "./wizard";

export const ICONS: Record<ModuleKind, IconName> = { citation: "tag", niche: "templates", city: "pin" };
export const count = (n: number, one: string) => `${n.toLocaleString("en")} ${one}${n === 1 ? "" : "s"}`;
export const box = "rounded-xl border border-[var(--pgx-card-border)] bg-surface-2";

/** A whole number kept within its limits. Up and Down change it by one. */
function NumberBox({ value, min = 0, max, onChange, label, className, ...p }: { value: number; min?: number; max: number; onChange: (n: number) => void; label: string; className?: string; "data-field"?: string; "aria-invalid"?: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const set = (n: number) => { const v = Math.min(max, Math.max(min, n)); onChange(v); return v; };
  return (
    <Input {...p} inputMode="numeric" role="spinbutton" aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} autoComplete="off" value={text ?? value} className={cx("w-16 text-center", className)}
      onFocus={(e) => e.target.select()} onBlur={() => setText(null)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 4), n = Number(digits);
        // too small stays on screen while typing; leaving the box shows the value in use
        setText(digits && n > max ? String(max) : digits);
        if (digits || !min) set(n);
      }}
      onKeyDown={(e) => {
        const by = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
        if (by) { e.preventDefault(); setText(null); set(value + by); }
      }} />
  );
}

export function Popup({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); return () => d?.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} className="pgx-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-surface p-6 text-slate-900 shadow-2xl">
      <h2 id={id} className="text-base font-semibold">{title}</h2>
      {children}
    </dialog>
  );
}

export const Facts = ({ items }: { items: [string, string][] }) => (
  <dl className={cx(box, "space-y-2 p-4 text-sm")}>{items.map(([k, v]) => <div key={k} className="flex justify-between gap-5"><dt className="shrink-0 text-slate-600">{k}</dt><dd className="min-w-0 break-words text-right font-medium text-slate-900">{v}</dd></div>)}</dl>
);
/** The credits something needs, those the team has, and the difference. */
export const ShortFacts = ({ needed, left }: { needed: number; left: number }) => <Facts items={[["Credits required", needed.toLocaleString("en")], ["Available balance", left.toLocaleString("en")], ["Credits missing", (needed - left).toLocaleString("en")]]} />;

function Timeline() {
  const { strategy: s, setStrategy, open, strategyIssues } = useWizard();
  const last = s.months[s.months.length - 1], full = s.months.length >= MAX_MONTHS;
  const onKey = (e: KeyboardEvent, i: number) => {
    const n = s.months.length, to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setStrategy((x) => ({ ...x, active: x.months[to].id }));
    e.currentTarget.parentElement?.querySelectorAll<HTMLElement>("[role=tab]")[to]?.focus();
  };
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon name="clock" size={16} className="text-brand-600" />Campaign Timeline</h3>
        <span className="text-xs text-slate-600">{count(s.months.length, "month")}{full && ", the most a campaign can have"}</span>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <div role="tablist" aria-label="Months" className="contents">
          {s.months.map((m, i) => {
            const on = m.id === s.active, links = liveLines(m, open).reduce((n, l) => n + l.quantity, 0), wrong = strategyIssues.some((x) => x.month === m.id);
            return (
              <button key={m.id} type="button" role="tab" id={`tab-${m.id}`} aria-selected={on} aria-controls="month-panel" tabIndex={on ? 0 : -1} onKeyDown={(e) => onKey(e, i)} onClick={() => setStrategy((x) => ({ ...x, active: m.id }))}
                className={cx("relative w-[76px] rounded-xl border py-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500", on ? "border-brand-500 bg-selected text-brand-700" : "border-slate-300 bg-surface text-slate-700 hover:border-slate-400")}>
                <span className="block text-[11px] font-medium">Month</span>
                <span className="block text-lg font-semibold leading-6">{i + 1}</span>
                <span className="block text-[11px] text-slate-600">{count(links, "link")}</span>
                {wrong && <span title="Needs your attention" className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-surface bg-red-600"><span className="sr-only">Needs your attention</span></span>}
              </button>
            );
          })}
        </div>
        <button type="button" disabled={full} onClick={() => setStrategy((x) => addMonth(x, last, false))} aria-label="Add month" className="flex w-[76px] flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-slate-300 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-brand-500 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:pointer-events-none disabled:opacity-50">
          <Icon name="plus" size={18} />Add
        </button>
      </div>
    </div>
  );
}

function ModuleRow({ line, month, change }: { line: ModuleLine; month: Month; change: (to: Partial<ModuleLine> | null) => void }) {
  const { strategy: s, business, terms, open } = useWizard();
  const { limit, credits } = terms.modules[line.kind], { label } = MODULES[line.kind], days = postingDays(line, month.drip), over = days.last - MONTH_DAYS;
  const locked = line.kind === "city" && !open;
  const cell = "mb-1 block text-xs font-medium text-slate-600";
  return (
    <li className={cx(box, "grid grid-cols-2 items-start gap-x-4 gap-y-3 p-4 md:grid-cols-[minmax(0,1.2fr)_auto_auto_minmax(0,1.4fr)_auto]", locked && "opacity-70")}>
      <div className="min-w-0 max-md:col-span-2 max-md:col-start-1 max-md:row-start-1 max-md:pr-10">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon name={ICONS[line.kind]} size={16} className="text-brand-600" />{label}</p>
        <p className="mt-1 text-xs text-slate-600">{locked ? "Locked, so it is not counted" : <>{count(line.quantity * credits, "credit")}. {days.first === days.last ? `Posts on day ${days.first}` : `Posts from day ${days.first} to ${days.last}`}{over > 0 && `, ${count(over, "day")} into the next month`}.</>}</p>
      </div>
      <div><span className={cell}>Quantity</span><NumberBox label={`${label} quantity`} value={line.quantity} min={1} max={Math.max(1, limit - used(month, line.kind) + line.quantity)} onChange={(quantity) => change({ quantity })} /></div>
      <div><span className={cell}>Posting delay (days)</span><NumberBox label={`${label} posting delay in days`} value={line.delay} max={MONTH_DAYS - 1} onChange={(delay) => change({ delay })} /></div>
      <div className="min-w-0 max-md:col-span-2">
        <span className={cell}>Links to</span>
        {line.kind === "citation" ? <p className="flex h-9 items-center truncate rounded-[10px] bg-surface px-3 text-sm text-slate-600" title={business.website}>Main website, always</p> : (
          <Select aria-label={`${label} links to`} value={line.page} onChange={(e) => change({ page: e.target.value })}>
            <option value="main">Main page</option>
            {s.pages.map((p, i) => <option key={p.id} value={p.id}>{p.name || `Service page ${i + 1}`}</option>)}
          </Select>
        )}
      </div>
      <button type="button" onClick={() => change(null)} aria-label={`Remove ${label}`} className="grid size-9 place-items-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 max-md:col-start-2 max-md:row-start-1 max-md:justify-self-end md:mt-5"><Icon name="x" size={16} /></button>
    </li>
  );
}

function MonthPanel({ askCity }: { askCity: () => void }) {
  const { strategy: s, setStrategy, business, terms, open, strategyIssues } = useWizard();
  const ask = useConfirm();
  const at = Math.max(0, s.months.findIndex((m) => m.id === s.active)), month = s.months[at], name = `Month ${at + 1}`;
  const requested = s.cityAnswer?.city === business.city && s.cityAnswer.requested;
  const edit = (change: (m: Month) => Month) => setStrategy((x) => ({ ...x, months: x.months.map((m) => (m.id === month.id ? change(m) : m)) }));
  const issue = strategyIssues.find((x) => x.month === month.id && x.field === "modules");
  const days = [...new Set(month.lines.map((l) => l.delay))].sort((a, b) => a - b);

  async function remove() {
    if (month.lines.length && !(await ask({ title: `Remove ${name}?`, message: `${count(month.lines.length, "module")} and the anchor settings of this month are removed. Later months move up one number.`, confirmLabel: "Remove month", tone: "danger" }))) return;
    setStrategy((x) => removeMonth(x, month.id));
  }
  async function removeDay(delay: number) {
    const n = month.lines.filter((l) => l.delay === delay).length;
    if (n > 1 && !(await ask({ title: `Remove day ${delay + 1}?`, message: `${count(n, "module")} that start on this day are removed from ${name}.`, confirmLabel: "Remove day", tone: "danger" }))) return;
    edit((m) => ({ ...m, lines: m.lines.filter((l) => l.delay !== delay) }));
  }

  return (
    <div role="tabpanel" id="month-panel" aria-labelledby={`tab-${month.id}`} className="mt-5 rounded-xl border border-[var(--pgx-card-border)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-[15px] font-semibold text-slate-900">{name}</h3>
        <Badge>{count(liveLines(month, open).length, "module")}</Badge>
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-1.5 text-sm text-slate-800">
          <Icon name="clock" size={15} className="text-brand-600" /><span className="font-medium">Drip window</span>
          <NumberBox label="Drip window in days" value={month.drip} max={MONTH_DAYS} onChange={(drip) => edit((m) => ({ ...m, drip }))} />
          <span>days</span><span className="text-xs text-slate-600">{month.drip > 1 ? "Links are spread evenly" : "All links post at once"}</span>
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button type="button" size="sm" variant="secondary" disabled={!month.lines.length || s.months.length >= MAX_MONTHS} onClick={() => setStrategy((x) => addMonth(x, month, true))}><Icon name="copy" size={14} />Duplicate to new month</Button>
          <Button type="button" size="sm" variant="danger" disabled={s.months.length < 2} onClick={remove}>Remove month</Button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={`Add a module to ${name}`}>
        {KINDS.map((k, i) => {
          const locked = k === "city" && !open, n = used(month, k), { label } = MODULES[k], { limit } = terms.modules[k];
          return (
            <Button key={k} type="button" variant="secondary" size="sm" data-field={i ? undefined : "modules"} disabled={!locked && n >= limit} onClick={() => (locked ? askCity() : edit((m) => addLine(m, k, limit)))} className={cx(locked && "border-dashed text-slate-500")}>
              <Icon name={locked ? "shield" : ICONS[k]} size={14} className={locked ? "" : "text-brand-600"} />{label} <span className="font-normal text-slate-600">{locked ? (requested ? "requested" : "locked") : `${n}/${limit}`}</span>
            </Button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-slate-600">
        {open ? `${business.city} is in the posting network, so City Blog is available.` : `City Blog is locked because ${business.city || "the city"} is not in the posting network.${requested ? " Your request is noted." : ""}`}
      </p>
      {issue && <p role="alert" className="mt-2 text-sm"><Err>{issue.text}</Err></p>}

      {month.lines.length ? (
        <>
          <ul aria-label={`Modules of ${name}`} className="mt-4 space-y-3">
            {month.lines.map((l) => <ModuleRow key={l.id} line={l} month={month} change={(to) => edit((m) => ({ ...m, lines: to ? m.lines.map((x) => (x.id === l.id ? { ...x, ...to } : x)) : m.lines.filter((x) => x.id !== l.id) }))} />)}
          </ul>
          <ul aria-label="Posting days" className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-700">
            {days.map((d) => (
              <li key={d} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 py-1 pl-3 pr-1">
                Day {d + 1}: {count(month.lines.filter((l) => l.delay === d).length, "module")}
                <button type="button" onClick={() => removeDay(d)} aria-label={`Remove day ${d + 1}`} title="Remove day" className="grid size-5 place-items-center rounded-full hover:bg-red-50 hover:text-red-700"><Icon name="x" size={12} /></button>
              </li>
            ))}
          </ul>
        </>
      ) : <div className="py-9 text-center"><p className="text-sm font-medium text-slate-800">No modules in this month yet</p><p className="mt-1 text-xs text-slate-600">Choose a module type above to add one.</p></div>}

      <div className="mt-6 border-t border-line pt-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon name="share" size={16} className="text-brand-600" />SEO Backlink Details, {name}</h3>
        <p className="mb-3 mt-0.5 text-xs text-slate-600">Used by the Niche Blog and City Blog links of this month that go to the main page.</p>
        <TargetEditor key={month.id} prefix="month" target={month.target} links={blogLinks([month], "main", open)} subject="" change={(to) => edit((m) => ({ ...m, target: { ...m.target, ...to } }))} />
      </div>
    </div>
  );
}

/** Target URL, keywords and percentages. The same for a month's main page and for a service page. */
function TargetEditor({ prefix, target: t, links, subject, change }: { prefix: string; target: Target; links: number; subject: string; change: (to: Partial<Target>) => void }) {
  const { business, strategy, strategyIssues } = useWizard();
  const ask = useConfirm();
  const error = (field: string) => strategyIssues.find((x) => x.field === `${prefix}-${field}` && (!x.month || x.month === strategy.active))?.text;
  const total = mixTotal(t.mix), advice = anchorAdvice(t), split = links ? splitAnchors(t, links) : null;
  const any = ANCHORS.some((a) => t.keywords[a.key].length);
  const replace = async (title: string, confirmLabel: string, to: Partial<Target>) => {
    if (any && t.custom && !(await ask({ title, message: "The keywords you typed for this page are removed.", confirmLabel, tone: "danger" }))) return;
    change({ ...to, custom: false });
  };
  return (
    <div className={cx(box, "p-4")}>
      <Field label="Target URL" hint={<Err>{error("url")}</Err>}>
        <Input type="url" value={t.url ?? business.website} onChange={(e) => change({ url: e.target.value })} placeholder="https://yoursite.com/page" data-field={`${prefix}-url`} aria-invalid={!!error("url")} className={error("url") && bad} />
      </Field>
      <div className="mb-3 mt-5 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">Keywords</h4>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="danger" disabled={!any} onClick={() => replace("Clear all keywords?", "Clear keywords", { keywords: { primary: [], generic: [], branded: [], partial: [] } })}><Icon name="x" size={14} />Clear</Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => replace("Replace your keywords?", "Regenerate", { keywords: generateKeywords(business, subject, t.round), round: t.round + 1 })}><Icon name="refresh" size={14} />Regenerate Keywords</Button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2" tabIndex={-1} data-field={`${prefix}-keywords`}>
        {ANCHORS.map((a) => (
          <div key={a.key} className="min-w-0 rounded-xl border border-line bg-surface p-3">
            <Tags label={`${a.label} keywords`} items={t.keywords[a.key]} onChange={(v) => change({ keywords: { ...t.keywords, [a.key]: v }, custom: true })} placeholder="Type a keyword, press Enter" />
            {!t.keywords[a.key].length && <p className="mt-2 text-xs text-slate-600">No keywords yet</p>}
          </div>
        ))}
      </div>
      {error("keywords") && <p role="alert" className="mt-2 text-xs"><Err>{error("keywords")}</Err></p>}

      <fieldset className="mt-5 border-t border-line pt-4">
        <legend className="sr-only">Anchor percentages</legend>
        <div className="flex flex-col gap-x-7 gap-y-3 sm:flex-row sm:flex-wrap">
          {ANCHORS.map((a, i) => (
            <div key={a.key} className="flex items-center gap-2.5 text-sm text-slate-800 max-sm:justify-between">
              <span>{a.label}</span>
              <span className="flex items-center gap-1"><NumberBox label={`${a.label} percentage`} value={t.mix[a.key]} max={100} onChange={(n) => change({ mix: { ...t.mix, [a.key]: n } })} data-field={i ? undefined : `${prefix}-mix`} aria-invalid={total !== 100} className={total !== 100 ? bad : undefined} />%</span>
            </div>
          ))}
        </div>
        <p role="status" className={cx("mt-3 text-sm font-medium", total === 100 ? "text-emerald-700" : "text-red-700")}>Total: {total}%{total !== 100 && `. ${total > 100 ? `Take away ${total - 100}%` : `Add ${100 - total}%`} to reach 100%.`}</p>
      </fieldset>

      <div className="mt-3 space-y-2.5">
        {(advice.mix || total !== 100) && (
          <Notice tone="amber">
            <p><b className="font-semibold">Anchor mix.</b> {advice.mix || "The percentages do not add up to 100%."}</p>
            <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => change({ mix: RECOMMENDED_MIX })}>Use recommended mix ({mixText(RECOMMENDED_MIX)})</Button>
          </Notice>
        )}
        {advice.missing && <Notice tone="amber"><b className="font-semibold">Missing keywords.</b> {advice.missing}</Notice>}
        {advice.repeated && <Notice tone="amber"><b className="font-semibold">Repeated keywords.</b> {advice.repeated}</Notice>}
      </div>
      <p className="mt-3 text-xs text-slate-600">
        {!links ? "No blog links use these settings yet." : split && total === 100 ? `${count(links, "blog link")}: ${ANCHORS.map((a) => `${split[a.key]} ${a.label}`).join(", ")}.` : `${count(links, "blog link")} will use these settings.`}
      </p>
    </div>
  );
}

function ServicePages() {
  const { strategy: s, setStrategy, open } = useWizard();
  const ask = useConfirm();
  async function remove(id: string, name: string, links: number) {
    if (links && !(await ask({ title: `Remove ${name}?`, message: `${count(links, "link")} will go to the main page instead.`, confirmLabel: "Remove page", tone: "danger" }))) return;
    setStrategy((x) => removePage(x, id));
  }
  return (
    <Section icon="external" title="Service Pages (optional)" note="Give a page its own keywords, then choose it under Links to in any month. Citations always go to the main website."
      action={<Button type="button" size="sm" variant="secondary" onClick={() => setStrategy(addPage)}><Icon name="plus" size={14} />Add a service page</Button>}>
      {s.pages.length ? (
        <ul className="space-y-5">
          {s.pages.map((p, i) => {
            const name = p.name || `Service page ${i + 1}`, links = blogLinks(s.months, p.id, open);
            const change = (to: Partial<typeof p>) => setStrategy((x) => ({ ...x, pages: x.pages.map((y) => (y.id === p.id ? { ...y, ...to } : y)) }));
            return (
              <li key={p.id}>
                <div className="mb-3 flex flex-wrap items-end gap-3">
                  <Field label={`Service page ${i + 1}: name`} className="min-w-0 flex-1 basis-56"><Input value={p.name} maxLength={80} onChange={(e) => change({ name: e.target.value })} placeholder="For example, Teeth whitening" /></Field>
                  <Button type="button" variant="danger" onClick={() => remove(p.id, name, links)} aria-label={`Remove ${name}`}>Remove</Button>
                </div>
                <TargetEditor prefix={p.id} target={p.target} links={links} subject={p.name} change={(to) => setStrategy((x) => ({ ...x, pages: x.pages.map((y) => (y.id === p.id ? { ...y, target: { ...y.target, ...to } } : y)) }))} />
              </li>
            );
          })}
        </ul>
      ) : <p className="text-sm text-slate-600">No service pages. All blog links go to the main page.</p>}
    </Section>
  );
}

/** Links by module type, one row for each page or month. */
export function LinkTable({ first, rows, sum }: { first: string; rows: ({ id: string; name: string; sub: string; total: number } & Record<ModuleKind, number>)[]; sum: Summary }) {
  const th = "whitespace-nowrap px-3 py-2 text-right text-xs font-semibold text-slate-600", td = "px-3 py-2.5 text-right tabular-nums";
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--pgx-card-border)]" tabIndex={0} role="region" aria-label={`Links by ${first.toLowerCase()}`}>
      <table className="w-full text-sm text-slate-800">
        <thead className="bg-surface-2"><tr><th scope="col" className={cx(th, "text-left!")}>{first}</th>{KINDS.map((k) => <th key={k} scope="col" className={th}>{MODULES[k].label}</th>)}<th scope="col" className={th}>Total</th><th scope="col" className={th}>Share</th></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className="border-t border-line">
              <th scope="row" className="max-w-56 px-3 py-2.5 text-left font-medium"><span className="block truncate">{p.name}</span><span className="block truncate text-xs font-normal text-slate-600">{p.sub}</span></th>
              {KINDS.map((k) => <td key={k} className={td}>{p[k]}</td>)}
              <td className={cx(td, "font-semibold")}>{p.total}</td><td className={td}>{sum.links ? Math.round((p.total / sum.links) * 100) : 0}%</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t border-line bg-surface-2 font-semibold"><th scope="row" className="px-3 py-2.5 text-left">Campaign</th>{KINDS.map((k) => <td key={k} className={td}>{sum.byKind[k]}</td>)}<td className={td}>{sum.links}</td><td className={td}>{sum.links ? 100 : 0}%</td></tr></tfoot>
      </table>
    </div>
  );
}

function Allocation() {
  const { strategy, business, terms } = useWizard();
  const sum = summarise(strategy, business, terms);
  return (
    <Section icon="columns" title="Link Allocation" note="Links per page over the whole campaign.">
      <LinkTable first="Page" rows={sum.pages.map((p) => ({ ...p, sub: p.url || "No URL yet" }))} sum={sum} />
    </Section>
  );
}

/** The button and popup for more credits: an admin adds them here, anyone else asks the admins for them. */
export function TopUp() {
  const { strategy: s, business, terms, topUp } = useWizard();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const { missing } = summarise(s, business, terms), title = topUp ? "Top Up Credits" : "Request Credits", name = campaignName(s, business);
  async function add(amount: number) {
    setState({ busy: true });
    const error = await topUp?.(amount);
    setState({ error: error || undefined });
    if (!error) setOpen(false);
  }
  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}><Icon name="plus" size={14} />{title}</Button>
      {open && (
        <Popup title={title} onClose={() => setOpen(false)}>
          <p className="mt-1.5 text-sm text-slate-600">Balance: {count(terms.balance, "credit")}.{missing > 0 && ` This campaign needs ${missing.toLocaleString("en")} more.`} {topUp ? "Credits are added for the whole team. No payment is taken." : "An admin gets your request. Once it is approved, the credits are added to the team's balance."}</p>
          {topUp && <div className="mt-4 grid grid-cols-3 gap-2">
            {TOP_UPS.map((n) => <Button key={n} type="button" variant="secondary" disabled={state.busy} onClick={() => add(n)}>Add {n}</Button>)}
          </div>}
          <div role="alert">{state.error && <div className="mt-4"><Notice tone="red">{state.error}</Notice></div>}</div>
          {!topUp && (
            <ActionForm action={requestCredits} onSuccess={() => setOpen(false)} className="mt-4 space-y-4">
              <Field label="Credits"><Input name="amount" type="number" min={1} max={MAX_ORDER} step={1} required defaultValue={Math.min(missing || TOP_UPS[0], MAX_ORDER)} /></Field>
              <Field label="Note for the admin (optional)"><Textarea name="note" rows={2} maxLength={MAX_NOTE} defaultValue={name && `For "${name}"`.slice(0, MAX_NOTE)} /></Field>
              <SubmitButton pendingText="Sending…">Send request</SubmitButton>
            </ActionForm>
          )}
          <div className="mt-5 flex items-center justify-between gap-3">
            <Link href="/credits" target="_blank" className="text-sm font-medium text-brand-700 hover:underline">Open Credits in a new tab</Link>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Close</Button>
          </div>
        </Popup>
      )}
    </>
  );
}

function CampaignSummary() {
  const { strategy: s, business, terms, paid } = useWizard();
  const sum = summarise(s, business, terms);
  const facts: [string, string, string?][] = [
    ["Total modules", String(sum.modules)],
    ["Campaign duration", count(s.months.length, "month"), sum.lastDay ? `Last link on day ${sum.lastDay}` : undefined],
    ["Total links", sum.links.toLocaleString("en")],
    ["Credits required", sum.credits.toLocaleString("en")],
    ["Available balance", terms.balance.toLocaleString("en"), paid ? `Includes ${paid} already paid for this campaign` : undefined],
  ];
  return (
    <Section icon="dollar" title="Campaign Summary" note={`Rates per link: ${KINDS.map((k) => `${MODULES[k].label} ${terms.modules[k].credits}`).join(", ")} credits.`} action={<TopUp />}>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {facts.map(([label, value, sub]) => (
          <div key={label} className={cx(box, "p-4")}><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{value}{sub && <span className="block text-xs font-normal text-slate-600">{sub}</span>}</dd></div>
        ))}
      </dl>
      <div className="mt-4" role="status">
        {sum.missing > 0 ? <Notice tone="red"><b className="font-semibold">Not enough credits.</b> This campaign needs {count(sum.missing, "more credit")}. You can keep planning, and buy them in the last step before you submit.</Notice>
          : sum.credits > 0 && <p className="text-sm text-slate-600">{count(terms.balance - sum.credits, "credit")} left after this campaign.</p>}
      </div>
    </Section>
  );
}

export function CampaignStrategyStep() {
  const { strategy: s, setStrategy, open, business: { city } } = useWizard();
  const [again, setAgain] = useState(false);
  // asked once for each city that is not covered, and again from the locked City Blog button
  const asking = !!city.trim() && !open && (again || s.cityAnswer?.city !== city);
  const answer = (requested: boolean) => { setAgain(false); setStrategy((x) => ({ ...x, cityAnswer: { city, requested } })); };
  const already = s.cityAnswer?.city === city && s.cityAnswer.requested;
  return (
    <>
      <Section title="Configure Campaign Modules" note="Plan what is posted each month and where it links to.">
        <Timeline />
        <MonthPanel askCity={() => setAgain(true)} />
      </Section>
      <ServicePages />
      <Allocation />
      <CampaignSummary />
      {asking && (
        <Popup title="Limited Posting Available" onClose={() => answer(already)}>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{city} is not in our posting network yet, so City Blog is locked. Citations and Niche Blog work as usual.</p>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{already ? "You have already asked for this city." : "You can ask for the city to be added."} The request is saved with the campaign, and admins see it in Settings.</p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => answer(already)}>Continue Without Requesting</Button>
            <Button type="button" disabled={already} onClick={() => answer(true)}>{already ? "Request noted" : "Send Request"}</Button>
          </div>
        </Popup>
      )}
    </>
  );
}
