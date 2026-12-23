"use client";
// Auto posting: the card with its switch and progress, the settings, the business's own photos, and the coming days.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import { Badge, Button, Card, Field, Input, Notice, Select, Textarea, cx } from "@/components/ui";
import { ShimmerText } from "@/components/premium";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { Dialog, useRun } from "@/components/gmb/reviews/shared";
import { cleanTopics, fairShares, hourText, planText, showDay, topicsFromRows } from "@/lib/gmb/posts/rules";
import { LIBRARY_MAX, PRESETS, TOPICS_MAX, WEEKDAYS, type ImageMode, type PhotoItem, type Plan, type QueueDay, type Topic } from "@/lib/gmb/posts/types";
import { busyDaysAction, copyGooglePhotosAction, deletePhotoAction, fillNextAction, planDayAction, planPictureAction, savePlanAction, suggestTopicsAction, switchPlanAction, uploadPhotoAction } from "@/app/(app)/gmb/posts/actions";
import { shrinkPhoto } from "./parts";

export type SavedPlan = Plan & { saved: boolean; lastError: string };

const Choice = ({ on, onClick, title, note }: { on: boolean; onClick: () => void; title: string; note: string }) => (
  <button type="button" role="radio" aria-checked={on} onClick={onClick} className={cx("rounded-xl border p-3 text-left", on ? "border-brand-600 bg-brand-50" : "border-line hover:border-slate-400")}>
    <span className="block text-sm font-semibold text-slate-900">{title}</span><span className="mt-0.5 block text-xs leading-5 text-slate-600">{note}</span>
  </button>
);

function Photos({ clientId, photos, connected }: { clientId: string; photos: PhotoItem[]; connected: boolean }) {
  const { busy, run } = useRun();
  const [n, setN] = useState("");
  const file = useRef<HTMLInputElement>(null);
  async function upload(files: FileList | null) {
    const list = [...(files ?? [])].slice(0, LIBRARY_MAX - photos.length);
    for (const [i, f] of list.entries()) {
      setN(`${i + 1} of ${list.length}`);
      const r = await run("upload", async () => {
        let small: Blob;
        try { small = await shrinkPhoto(f); } catch (e) { return { ok: false as const, error: `${f.name}: ${(e as Error).message}` }; }
        const form = new FormData();
        form.set("photo", small, "photo.jpg"); form.set("library", "1");
        return uploadPhotoAction(clientId, form);
      });
      if (!r) break;
    }
    setN("");
    if (file.current) file.current.value = "";
  }
  return (
    <div className="rounded-xl border border-line p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-medium text-slate-700">The business&apos;s own photos <span className="font-normal tabular-nums text-slate-500">{photos.length} of {LIBRARY_MAX}</span></p>
        <input ref={file} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Add photos" onChange={(e) => upload(e.target.files)} />
        <Button type="button" size="sm" variant="secondary" disabled={!!busy || photos.length >= LIBRARY_MAX} onClick={() => file.current?.click()}><Icon name="plus" size={14} />{busy === "upload" ? `Adding ${n}…` : "Add photos"}</Button>
        {connected && <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={async () => { const r = await run("google", () => copyGooglePhotosAction(clientId)); if (r) toast.success(r.added ? `${r.added} ${r.added === 1 ? "photo" : "photos"} copied.${r.left ? ` ${r.left} more are there: press it again.` : ""}` : "No new photos on the profile."); }}>{busy === "google" ? "Copying…" : "Copy from Google"}</Button>}
      </div>
      {photos.length > 0 ? (
        <ul className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-7">
          {photos.map((p) => (
            <li key={p.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- our own route, already small */}
              <img src={p.path} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-lg border border-line object-cover" />
              <button type="button" aria-label="Take this photo out" disabled={!!busy} onClick={() => run("out", () => deletePhotoAction(clientId, p.id), "Photo taken out.")} className="absolute right-1 top-1 grid size-6 place-items-center rounded-full border border-line bg-surface text-slate-700 hover:border-red-500 hover:text-red-700"><Icon name="x" size={12} /></button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-xs leading-5 text-slate-500">Photos of the work, the team or the place. The plan uses each one in turn.</p>}
    </div>
  );
}

function Topics({ clientId, topics, setTopics, aiOn }: { clientId: string; topics: Topic[]; setTopics: (t: Topic[]) => void; aiOn: boolean }) {
  const [text, setText] = useState("");
  const [ideas, setIdeas] = useState<{ topics: string[]; from: string[] } | null>(null);
  const { busy, run } = useRun();
  const file = useRef<HTMLInputElement>(null);
  const set = (i: number, v: Partial<Topic>) => setTopics(topics.map((x, n) => (n === i ? { ...x, ...v } : x)));
  const sum = topics.reduce((a, x) => a + (x.share || 0), 0);
  function add(rows: Topic[]) {
    const next = cleanTopics([...topics, ...rows]), n = next.length - topics.length;
    if (n > 0) setTopics(next.every((x, i) => i >= topics.length || x.share === topics[i].share) && sum ? next.map((x) => (x.share ? x : { ...x, share: Math.max(1, Math.round(sum / topics.length)) })) : next);
    toast[n > 0 ? "success" : "error"](n > 0 ? `${n} ${n === 1 ? "topic" : "topics"} added.` : "Nothing new to add.");
    return n;
  }
  const parse = (s: string) => topicsFromRows(Papa.parse<string[]>(s.trim(), { skipEmptyLines: "greedy" }).data);
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Textarea value={text} rows={2} aria-label="New topics" onChange={(e) => setText(e.target.value)} placeholder={"One topic on each line, with a link after a comma if you like\nteeth whitening, https://example.com/whitening"} className="min-w-0 flex-1 text-sm" />
        <div className="flex shrink-0 flex-wrap gap-2 sm:w-36 sm:flex-col">
          <Button type="button" size="sm" variant="secondary" disabled={!text.trim()} onClick={() => { if (add(parse(text))) setText(""); }}><Icon name="plus" size={14} />Add</Button>
          <input ref={file} type="file" accept=".csv,text/csv,text/plain" className="sr-only" tabIndex={-1} aria-label="Topics from a CSV file" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > 200_000) { toast.error("This file is larger than 200 KB. A topic list is much smaller."); return; } add(parse(await f.text())); }} />
          <Button type="button" size="sm" variant="secondary" onClick={() => file.current?.click()}>From a CSV file</Button>
        </div>
      </div>
      {aiOn && <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={async () => { const r = await run("ideas", () => suggestTopicsAction(clientId, topics.map((x) => x.text))); if (r) setIdeas(r); }}><Icon name="sparkle" size={14} />{busy === "ideas" ? "Looking…" : "Suggest topics"}</Button>}
      {busy === "ideas" && <p role="status" className="text-xs"><ShimmerText>Reading the website and the profile…</ShimmerText></p>}
      {ideas && ideas.topics.length > 0 && (
        <div className="rounded-xl border border-line bg-surface-2 p-3">
          <p className="text-xs text-slate-600">From {ideas.from.join(", ")}. Press one to add it.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ideas.topics.map((x) => <button key={x} type="button" onClick={() => { add([{ text: x, share: 0, url: "" }]); setIdeas({ ...ideas, topics: ideas.topics.filter((y) => y !== x) }); }} className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-slate-700 hover:border-brand-600 hover:text-brand-700">+ {x}</button>)}
          </div>
        </div>
      )}
      {topics.length > 0 ? (
        <>
          <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {topics.map((x, i) => (
              <li key={x.text} className="grid grid-cols-[minmax(0,1fr)_4.5rem_2rem] items-center gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_4.5rem_2rem]">
                <span className="text-sm text-slate-800 [overflow-wrap:anywhere]">{x.text}</span>
                <Input value={x.url} aria-label={`Link for ${x.text}`} placeholder="Link (optional)" onChange={(e) => set(i, { url: e.target.value })} className="order-last col-span-3 h-8 text-xs sm:order-none sm:col-span-1" />
                <span className="flex items-center gap-1"><Input type="number" min={0} max={100} value={x.share || ""} placeholder="0" aria-label={`Share of ${x.text} in percent`} onChange={(e) => set(i, { share: Math.max(0, Math.min(100, Math.round(Number(e.target.value)) || 0)) })} className="h-8 w-12 px-1.5 text-center text-xs" /><span className="text-xs text-slate-500">%</span></span>
                <button type="button" aria-label={`Remove ${x.text}`} onClick={() => setTopics(topics.filter((_, n) => n !== i))} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"><Icon name="x" size={14} /></button>
              </li>
            ))}
          </ul>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>{topics.length} of {TOPICS_MAX} topics. {sum === 0 ? "All get the same share." : sum === 100 ? "The shares add up to 100%." : `The shares add up to ${sum}%, so they are scaled to 100% when you save.`}</span>
            <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => setTopics(fairShares(topics.map((x) => ({ ...x, share: 0 }))))}>Split evenly</button>
            <button type="button" className="font-semibold text-red-700 hover:underline dark:text-red-300" onClick={() => setTopics([])}>Clear all</button>
          </p>
          <p className="text-xs leading-5 text-slate-500">A topic with a link gets a “Learn more” button to that page, and AI reads the page before it writes.</p>
        </>
      ) : <p className="text-xs leading-5 text-slate-500">Without topics, AI picks one of the services, or something that fits the season.</p>}
    </div>
  );
}

function PlanDialog({ clientId, saved, photos, connected, aiOn, onClose, onFirst }: { clientId: string; saved: SavedPlan; photos: PhotoItem[]; connected: boolean; aiOn: boolean; onClose: () => void; onFirst: () => void }) {
  const [p, setP] = useState<Plan>(saved);
  const { busy, run } = useRun();
  const set = (v: Partial<Plan>) => setP((x) => ({ ...x, ...v }));
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
  const preset = PRESETS.find((x) => x.monthly === p.monthly && (p.monthly || same(x.days, p.days)))?.key;
  const pictures: [ImageMode, string, string][] = [["none", "No picture", "Words and a button only"], ["own", "Your own photos", "Each one in turn"], ...(aiOn ? [["ai", "AI pictures", "Up to 30 a month, about 1 cent each"] as [ImageMode, string, string]] : [])];
  return (
    <Dialog wide title="Auto posting" description="What the plan writes about, on which days, and whether you look first." onClose={onClose}>
      <form className="space-y-7" onSubmit={async (e) => {
        e.preventDefault();
        const r = await run("save", () => savePlanAction(clientId, { ...p, topics: p.topics.some((x) => x.share) ? fairShares(p.topics) : p.topics }), saved.saved ? "Plan saved." : "Auto posting is on.");
        if (r) { onClose(); if (!saved.saved) onFirst(); }
      }}>
        <section>
          <h3 className="text-sm font-semibold text-slate-900">How often</h3>
          <div role="radiogroup" aria-label="How often" className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{PRESETS.map((x) => <Choice key={x.key} on={preset === x.key} title={x.label} note={x.note} onClick={() => set({ days: x.monthly ? [p.days[0] ?? 2] : x.days, monthly: x.monthly })} />)}</div>
          <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-3">
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">{p.monthly ? "The first … of the month" : "Days"}</p>
              <div className="flex flex-wrap gap-1.5">{WEEKDAYS.map((d, i) => { const n = i + 1, on = p.days.includes(n); return <button key={d} type="button" aria-pressed={on} onClick={() => set({ days: p.monthly ? [n] : on ? (p.days.length > 1 ? p.days.filter((x) => x !== n) : p.days) : [...p.days, n].sort() })} className={cx("h-9 w-12 rounded-lg border text-sm font-medium", on ? "border-brand-600 bg-brand-600 text-white" : "border-line text-slate-700 hover:border-slate-400")}>{d}</button>; })}</div>
            </div>
            <Field label="Time"><Select value={p.hour} onChange={(e) => set({ hour: Number(e.target.value) })} className="w-32">{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourText(h)}</option>)}</Select></Field>
            {connected && !p.monthly && <Button type="button" variant="secondary" disabled={!!busy} onClick={async () => { const r = await run("busy", () => busyDaysAction(clientId, p.days.length)); if (r) { set({ days: r.days }); toast.success(`${r.days.map((d) => WEEKDAYS[d - 1]).join(", ")}: the most ${r.by === "actions" ? "calls, clicks and direction requests" : "profile views"} in the last 90 days.`); } }}>{busy === "busy" ? "Looking…" : "Use the busiest days on Google"}</Button>}
          </div>
          <p className="mt-2 text-xs text-slate-500">{planText(p)}, {p.timezone.replace(/_/g, " ")} time.</p>
        </section>
        <section><h3 className="mb-2 text-sm font-semibold text-slate-900">What to write about</h3><Topics clientId={clientId} topics={p.topics} setTopics={(topics) => set({ topics })} aiOn={aiOn} /></section>
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Pictures</h3>
          <div role="radiogroup" aria-label="Pictures" className={cx("grid gap-2", pictures.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>{pictures.map(([k, title, note]) => <Choice key={k} on={p.imageMode === k} title={title} note={note} onClick={() => set({ imageMode: k })} />)}</div>
          {p.imageMode === "ai" && <p className="text-xs leading-5 text-amber-800 dark:text-amber-300">AI pictures are illustrations. Real photos of the business do better and never mislead anyone.</p>}
          {p.imageMode === "own" && <Photos clientId={clientId} photos={photos} connected={connected} />}
        </section>
        <div className="grid items-start gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
          <Field label="Button on posts without a link"><Select value={p.cta} onChange={(e) => set({ cta: e.target.value as Plan["cta"] })} className="w-full"><option value="none">No button</option><option value="learn_more">Learn more (the website)</option><option value="call">Call now</option></Select></Field>
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Before a post goes out</p>
            <div role="radiogroup" aria-label="Before a post goes out" className="grid gap-2 sm:grid-cols-2">
              <Choice on={p.approve} title="I approve each post" note="A post nobody approved does not go out" onClick={() => set({ approve: true })} />
              <Choice on={!p.approve} title={connected ? "They go out on their own" : "Plan them without asking"} note={connected ? "You can still change or delete them first" : "You are told when to put each one up"} onClick={() => set({ approve: false })} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-line pt-5"><Button disabled={!!busy}>{busy === "save" ? "Saving…" : saved.saved ? "Save the plan" : "Save and switch on"}</Button><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button></div>
      </form>
    </Dialog>
  );
}

export function PlanCard({ clientId, plan, queue, photos, connected, aiOn, onOpenPost }: { clientId: string; plan: SavedPlan; queue: QueueDay[]; photos: PhotoItem[]; connected: boolean; aiOn: boolean; onOpenPost: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [job, setJob] = useState<{ done: number; total: number; on: boolean } | null>(null);
  const stop = useRef(false);
  const router = useRouter();
  const { busy, run } = useRun();
  const ask = useConfirm();
  const left = queue.filter((d) => d.state === "open").length, shown = all ? queue : queue.slice(0, 6);

  /** Writes the open days one after the other. The first save has no fresh list yet, so the server says how many are left. */
  async function fill(first = false) {
    const on = plan.enabled || first;
    stop.current = false;
    let done = 0;
    setJob({ done: 0, total: left, on });
    for (;;) {
      const r = await run("fill", () => fillNextAction(clientId, done === 0));
      if (!r || !r.wrote) break;
      if (r.picture && !stop.current) await planPictureAction(clientId, r.picture).catch(() => null);
      done++;
      setJob({ done, total: done + r.left, on });
      router.refresh();
      if (!r.left || stop.current) break;
    }
    setJob(null);
    if (done) toast.success(`${done} ${done === 1 ? "post" : "posts"} written.${plan.approve ? " They wait for your approval." : ""}`);
  }

  return (
    <Card title={<span className="flex items-center gap-2">Auto posting <Badge tone={plan.enabled ? "green" : "gray"} dot>{plan.enabled ? "On" : "Off"}</Badge></span>} description="AI writes the posts of the next 4 weeks.">
      <div className="space-y-4">
        {!aiOn && <Notice tone="amber">AI is not switched on. An admin adds an OpenAI key under Settings, then the plan can write.</Notice>}
        {plan.enabled && plan.lastError && <Notice tone="red">The plan could not write: {plan.lastError}</Notice>}
        {plan.saved ? (
          <ul className="space-y-1.5 text-sm text-slate-700">
            {([["calendar", planText(plan)], ["layers", plan.topics.length ? `${plan.topics.length} ${plan.topics.length === 1 ? "topic" : "topics"}` : "AI picks the topics"], ["image", { none: "No pictures", ai: "AI pictures", own: `Your own photos (${photos.length})` }[plan.imageMode]], ["check", plan.approve ? "You approve each post first" : connected ? "Posts go out on their own" : "Posts are planned without asking you"]] as const).map(([icon, text]) => <li key={icon} className="flex items-start gap-2"><Icon name={icon} size={15} className="mt-0.5 shrink-0 text-brand-700" /><span className="min-w-0">{text}</span></li>)}
          </ul>
        ) : <p className="text-sm leading-6 text-slate-600">Pick the days and the topics once. The plan writes ahead, and you approve before anything goes out.</p>}
        {job ? (
          <div role="status" className="rounded-xl border border-line p-3">
            <p className="flex items-center justify-between gap-2 text-sm"><ShimmerText>Writing the posts…</ShimmerText><span className="font-mono text-xs tabular-nums text-slate-600">{job.done} / {Math.max(job.total, job.done + 1)}</span></p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: `${Math.round((job.done / Math.max(1, job.total, job.done + 1)) * 100)}%` }} /></div>
            <p className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500"><span>{job.on ? "If you leave, the plan writes the rest on its own." : "Stay on this page until it is done."}</span><button type="button" className="shrink-0 font-semibold text-brand-700 hover:underline" onClick={() => { stop.current = true; }}>Stop</button></p>
          </div>
        ) : plan.saved && aiOn && left > 0 && <Button type="button" className="w-full" disabled={!!busy} onClick={() => fill()}><Icon name="sparkle" size={15} />{left === queue.length ? "Write the next 4 weeks" : `Write the ${left} open ${left === 1 ? "day" : "days"}`}</Button>}
        <div className={cx("grid gap-2", plan.saved && "grid-cols-2")}>
          <Button type="button" variant={plan.saved ? "secondary" : "primary"} disabled={!!job || !aiOn} onClick={() => setOpen(true)}><Icon name="settings" size={14} />{plan.saved ? "Settings" : "Set it up"}</Button>
          {plan.saved && <Button type="button" variant="secondary" disabled={!!busy || !!job} onClick={async () => {
            if (plan.enabled && !(await ask({ title: "Switch auto posting off?", message: "Nothing new is written. Posts already on the calendar stay, and planned ones still go out.", confirmLabel: "Switch it off" }))) return;
            await run("switch", () => switchPlanAction(clientId, !plan.enabled), plan.enabled ? "Auto posting is off." : "Auto posting is on.");
          }}>{plan.enabled ? "Switch off" : "Switch on"}</Button>}
        </div>
        {plan.saved && queue.length > 0 && (
          <div className="border-t border-line pt-3">
            <p className="text-xs font-medium text-slate-500">Coming days</p>
            <ul className="mt-1">
              {shown.map((d) => (
                <li key={d.day} className="flex items-center gap-2 py-1.5 text-sm">
                  <span className={cx("size-2 shrink-0 rounded-full", d.state === "written" ? "bg-emerald-500" : d.state === "out" ? "bg-slate-300" : "border border-slate-400")} />
                  <span className={cx("w-24 shrink-0 tabular-nums", d.state === "out" ? "text-slate-400 line-through" : "text-slate-700")}>{showDay(d.day)}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{d.state === "written" ? d.topic : d.state === "out" ? "Left out" : "Not written yet"}</span>
                  {d.postId ? <button type="button" className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => onOpenPost(d.postId!)}>Open</button>
                    : <button type="button" disabled={!!busy} className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => run("day", () => planDayAction(clientId, d.day, d.state !== "out"), d.state === "out" ? "Day put back." : "Day left out.")}>{d.state === "out" ? "Put back" : "Leave out"}</button>}
                </li>
              ))}
            </ul>
            {queue.length > 6 && <button type="button" onClick={() => setAll(!all)} className="mt-1 text-xs font-semibold text-brand-700 hover:underline">{all ? "Show fewer" : `Show all ${queue.length} days`}</button>}
          </div>
        )}
      </div>
      {open && <PlanDialog clientId={clientId} saved={plan} photos={photos} connected={connected} aiOn={aiOn} onClose={() => setOpen(false)} onFirst={() => fill(true)} />}
    </Card>
  );
}
