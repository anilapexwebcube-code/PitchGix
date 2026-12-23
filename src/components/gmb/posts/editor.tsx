"use client";
// Writing or changing one post: words (with AI), button, picture and time, next to how it looks on Google.
import { useRef, useState } from "react";
import { Button, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { GlowButton, ShimmerText } from "@/components/premium";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { Dialog, ProblemList, useRun } from "@/components/gmb/reviews/shared";
import { POST_CHARS } from "@/lib/gmb/reviews/rules";
import { checkPost, dayIn, happeningProblems, showTime, momentOf, timeIn } from "@/lib/gmb/posts/rules";
import { COUPON_CHARS, CTAS, TERMS_CHARS, TITLE_CHARS, needsLink, type CalPost, type Cta, type Happening, type PhotoItem, type SaveMode } from "@/lib/gmb/posts/types";
import { drawPictureAction, savePostAction, uploadPhotoAction, writePostAction } from "@/app/(app)/gmb/posts/actions";
import { HappeningInfo } from "./happening-info";
import { shrinkPhoto } from "./parts";

const KINDS = [{ key: "update", label: "Update", icon: "megaphone", note: "News, a service or a tip" }, { key: "event", label: "Event", icon: "calendar", note: "Something on certain days" }, { key: "offer", label: "Offer", icon: "tag", note: "A deal with an end date" }] as const;
type Kind = (typeof KINDS)[number]["key"];
type Pic = { id: string; path: string; ai: boolean } | null;
export type EditorProps = {
  client: { id: string; name: string; website: string }; post: CalPost | null; day: string; tz: string; connected: boolean; aiOn: boolean;
  photos: PhotoItem[]; pictures: { used: number; max: number }; onClose: () => void;
};

export function Editor({ client, post, day: startDay, tz, connected, aiOn, photos, pictures, onClose }: EditorProps) {
  const today = dayIn(new Date(), tz);
  const [topic, setTopic] = useState(post?.topic ?? "");
  const [text, setText] = useState(post?.text ?? "");
  const [cta, setCta] = useState<Cta>(post?.cta ?? "none");
  const [url, setUrl] = useState(post?.ctaUrl ?? "");
  const [pic, setPic] = useState<Pic>(post?.picture ? { id: post.picture.kind === "review" ? "review" : post.picture.photo, path: post.picture.path, ai: post.picture.kind === "ai" } : null);
  const [day, setDay] = useState(post?.scheduledAt ? dayIn(post.scheduledAt, tz) : startDay);
  const [time, setTime] = useState(post?.scheduledAt ? timeIn(post.scheduledAt, tz) : "10:00");
  const [kind, setKind] = useState<Kind>(post?.happening?.kind ?? "update");
  const [h, setH] = useState<Omit<Happening, "kind">>(() => { const d = startDay || today; return post?.happening ?? { title: "", from: d, fromTime: "09:00", to: d, toTime: "17:00", coupon: "", terms: "", link: "" }; });
  const [made, setMade] = useState(pictures.used);
  const [touched, setTouched] = useState(false);
  const { busy, run } = useRun();
  const ask = useConfirm();
  const file = useRef<HTMLInputElement>(null);
  const happening: Happening | null = kind === "update" ? null : { ...h, kind }, offer = kind === "offer";
  const check = checkPost(text, client.name, offer), typed = text.trim().length > 0, button = CTAS.find((c) => c.key === cta)!;
  const touch = <T,>(set: (v: T) => void) => (v: T) => { set(v); setTouched(true); };
  const at = day ? momentOf(day, time, tz) : null;
  // without a day it is judged as if it went up now
  const wrong = happening ? happeningProblems({ ...happening, title: happening.title.trim() }, { at: at ?? new Date(), tz, business: client.name }) : [];
  const put = (v: Partial<typeof h>) => { setH((x) => ({ ...x, ...v })); setTouched(true); };
  const pickKind = (k: Kind) => {
    if (k === kind) return;
    // an offer usually runs for days from midnight on, an event for hours
    if (k === "offer" && h.fromTime === "09:00" && h.toTime === "17:00") put({ fromTime: "00:00", toTime: "23:59" });
    if (k === "event" && h.fromTime === "00:00" && h.toTime === "23:59") put({ fromTime: "09:00", toTime: "17:00" });
    setKind(k); setTouched(true);
  };

  async function write() {
    if (typed && touched && !(await ask({ title: "Write it again?", message: "The words you have now are replaced.", confirmLabel: "Write it again" }))) return;
    const r = await run("write", () => writePostAction(client.id, { topic, url: offer ? h.link : needsLink(cta) ? url : "", day, happening }));
    if (r) { setText(r.text); setTopic(r.topic); setTouched(true); }
  }
  async function upload(f: File | undefined) {
    if (!f) return;
    const r = await run("upload", async () => {
      let small: Blob;
      try { small = await shrinkPhoto(f); } catch (e) { return { ok: false as const, error: (e as Error).message }; }
      const form = new FormData();
      form.set("photo", small, "photo.jpg");
      return uploadPhotoAction(client.id, form);
    });
    if (r) { setPic({ id: r.photo.id, path: r.photo.path, ai: false }); setTouched(true); }
    if (file.current) file.current.value = "";
  }
  async function draw() {
    const r = await run("draw", () => drawPictureAction(client.id, { text, topic }));
    if (r) { setPic({ id: r.photo.id, path: r.photo.path, ai: true }); setMade(made + 1); setTouched(true); }
  }
  async function save(mode: SaveMode) {
    if (mode === "now" && !(await ask({ title: "Put this post on Google now?", message: "Everyone who sees the profile can read it.", confirmLabel: "Publish now" }))) return;
    const r = await run(mode, () => savePostAction(client.id, { id: post?.id ?? null, text, topic, cta, ctaUrl: url, picture: pic?.id ?? "", day, time, happening }, mode));
    if (r) { toast.success(r.message); onClose(); }
  }
  async function close() {
    if (busy) return;
    if (!touched || (await ask({ title: "Close without saving?", message: "What you changed is lost.", confirmLabel: "Close" }))) onClose();
  }

  return (
    <Dialog wide title={post ? "Edit the post" : "New post"} description={client.name} onClose={close}>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-5">
          <div role="radiogroup" aria-label="Kind of post" className="grid grid-cols-3 gap-2">
            {KINDS.map((k) => (
              <button key={k.key} type="button" role="radio" aria-checked={kind === k.key} onClick={() => pickKind(k.key)}
                className={cx("rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 sm:p-3", kind === k.key ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-[var(--pgx-card-border)] bg-surface hover:border-slate-400")}>
                <span className={cx("flex items-center gap-1.5 text-sm font-semibold", kind === k.key ? "text-brand-700" : "text-slate-800")}><Icon name={k.icon} size={15} />{k.label}</span>
                <span className="mt-0.5 hidden text-xs text-slate-500 sm:block">{k.note}</span>
              </button>
            ))}
          </div>
          {happening && (
            <fieldset className="space-y-3 rounded-xl border border-[var(--pgx-card-border)] bg-surface-2 p-3.5">
              <legend className="sr-only">{offer ? "The offer" : "The event"}</legend>
              <Field label={offer ? "Title of the offer" : "Name of the event"}><Input value={h.title} maxLength={TITLE_CHARS} onChange={(e) => put({ title: e.target.value })} placeholder={offer ? "For example: 20% off the first clean" : "For example: Open day at the workshop"} className="w-full" /></Field>
              <div className="space-y-3">
                <Field label="Starts"><span className="grid grid-cols-2 gap-2"><Input type="date" aria-label="Start day" value={h.from} onChange={(e) => put({ from: e.target.value, ...(h.to < e.target.value ? { to: e.target.value } : {}) })} className="w-full" /><Input type="time" aria-label="Start time" value={h.fromTime} onChange={(e) => put({ fromTime: e.target.value })} className="w-full" /></span></Field>
                <Field label="Ends"><span className="grid grid-cols-2 gap-2"><Input type="date" aria-label="End day" value={h.to} min={h.from} onChange={(e) => put({ to: e.target.value })} className="w-full" /><Input type="time" aria-label="End time" value={h.toTime} onChange={(e) => put({ toTime: e.target.value })} className="w-full" /></span></Field>
              </div>
              {offer && (
                <>
                  <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
                    <Field label="Code (optional)"><Input value={h.coupon} maxLength={COUPON_CHARS} onChange={(e) => put({ coupon: e.target.value })} placeholder="WINTER20" className="w-full font-mono" /></Field>
                    <Field label="Link to use it (optional)"><Input value={h.link} onChange={(e) => put({ link: e.target.value })} placeholder="https://" inputMode="url" className="w-full" /></Field>
                  </div>
                  <Field label="Terms (optional)"><Textarea value={h.terms} rows={2} maxLength={TERMS_CHARS} onChange={(e) => put({ terms: e.target.value })} placeholder="For new customers. Not with other offers." className="w-full" /></Field>
                </>
              )}
              {h.title.trim() && wrong.length > 0 && <ProblemList problems={{ blocking: wrong, warnings: [], ok: false }} />}
            </fieldset>
          )}
          <Field label="What is it about?" hint={aiOn ? "Leave it empty and AI picks one of the services or something for the season." : "Only for you, to find the post again. AI writing needs an OpenAI key in Settings."}>
            <span className="flex flex-col gap-2 sm:flex-row">
              <Input value={topic} maxLength={120} onChange={(e) => touch(setTopic)(e.target.value)} placeholder="For example: teeth cleaning before the holidays" className="min-w-0 flex-1" />
              {aiOn && <GlowButton type="button" onClick={write} disabled={!!busy} className="shrink-0 text-sm"><Icon name="sparkle" size={15} />{busy === "write" ? "Writing…" : typed ? "Write again" : "Write it for me"}</GlowButton>}
            </span>
          </Field>
          <div>
            <Field label="Words of the post">
              <Textarea value={text} rows={7} onChange={(e) => touch(setText)(e.target.value)} disabled={busy === "write"} placeholder="Say one thing people should know, in the first sentence." className="w-full leading-relaxed" />
            </Field>
            <p className="mt-1 text-right font-mono text-xs tabular-nums text-slate-500">{text.trim().length.toLocaleString("en-US")} / {POST_CHARS.toLocaleString("en-US")}</p>
            {typed && <ProblemList problems={check} className="mt-1" />}
          </div>
          {offer ? <p className="text-xs leading-5 text-slate-500">Google shows no button on an offer. People use the link or the code above.</p> : <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <Field label="Button"><Select value={cta} onChange={(e) => { const v = e.target.value as Cta; touch(setCta)(v); if (needsLink(v) && !url) setUrl(client.website); }} className="w-full">{CTAS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select></Field>
            {needsLink(cta) ? <Field label="Where the button goes"><Input value={url} onChange={(e) => touch(setUrl)(e.target.value)} placeholder="https://" inputMode="url" className="w-full" /></Field>
              : <p className="self-end pb-2 text-xs leading-5 text-slate-500">{cta === "call" ? "It calls the number on the Google profile." : "A button gives people something to do next."}</p>}
          </div>}

          <fieldset>
            <legend className="text-sm font-medium text-slate-700">Picture</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Upload a photo" tabIndex={-1} onChange={(e) => upload(e.target.files?.[0])} />
              <Button type="button" variant="secondary" size="sm" disabled={!!busy} onClick={() => file.current?.click()}><Icon name="image" size={14} />{busy === "upload" ? "Uploading…" : "Upload a photo"}</Button>
              {aiOn && <Button type="button" variant="secondary" size="sm" disabled={!!busy || made >= pictures.max || (!typed && !topic.trim())} onClick={draw}><Icon name="sparkle" size={14} />{busy === "draw" ? "Drawing…" : "Make one with AI"}</Button>}
              {pic && <Button type="button" variant="danger" size="sm" disabled={!!busy} onClick={() => touch(setPic)(null)}><Icon name="x" size={14} />Remove picture</Button>}
            </div>
            {photos.length > 0 && (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="The business's own photos">
                {photos.map((f, i) => (
                  <button key={f.id} type="button" aria-label={`Use photo ${i + 1}`} aria-pressed={pic?.id === f.id} onClick={() => touch(setPic)({ id: f.id, path: f.path, ai: f.source === "ai" })} className={cx("shrink-0 overflow-hidden rounded-lg border-2", pic?.id === f.id ? "border-brand-600" : "border-line hover:border-slate-400")}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- our own route, already small */}
                    <img src={f.path} alt="" loading="lazy" className="h-14 w-[4.7rem] object-cover" />
                  </button>
                ))}
              </div>
            )}
            <p className="mt-2 text-xs leading-5 text-slate-500">{busy === "draw" ? <ShimmerText>Drawing the picture. This takes up to 40 seconds.</ShimmerText> : aiOn ? `A real photo of the work does better than a drawn one. AI pictures this month: ${made} of ${pictures.max}, about 1 cent each on the OpenAI key.` : "A real photo of the work or the place does best."}</p>
          </fieldset>
        </div>

        <div className="min-w-0 space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium text-slate-500">How it looks on Google</p>
            <div className="overflow-hidden rounded-xl border border-[var(--pgx-card-border)] bg-surface shadow-sm">
              {pic ? (
                // eslint-disable-next-line @next/next/no-img-element -- our own route, already the right size
                <img src={pic.path} alt="Picture of the post" className={cx("aspect-[4/3] w-full object-cover", busy === "draw" && "opacity-50")} />
              ) : <span className="grid aspect-[4/3] w-full place-items-center border-b border-line bg-surface-2 text-xs text-slate-500"><span className="grid justify-items-center gap-1.5"><Icon name="image" size={24} />No picture</span></span>}
              <div className="p-3.5">
                <p className="text-sm font-semibold text-slate-900">{client.name}</p>
                {happening && <HappeningInfo h={happening} className="mt-1.5" />}
                <p className="mt-1.5 line-clamp-6 whitespace-pre-line text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]">{text.trim() || <span className="text-slate-400">The words show up here.</span>}</p>
                {cta !== "none" && !offer && <span className="mt-3 inline-block rounded-full border border-line px-3.5 py-1.5 text-xs font-semibold text-brand-700">{button.label}</span>}
              </div>
            </div>
            {pic?.ai && <p className="mt-2 text-xs leading-5 text-amber-800 dark:text-amber-300">This picture is made by AI. It must not pass for a real photo of the place, the staff or a result.</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Day"><Input type="date" value={day} min={today} onChange={(e) => touch(setDay)(e.target.value)} className="w-full" /></Field>
            <Field label="Time"><Input type="time" value={time} onChange={(e) => touch(setTime)(e.target.value)} className="w-full" /></Field>
          </div>
          <p className="text-xs leading-5 text-slate-500">{at ? <>{showTime(at, tz)}, {tz.replace(/_/g, " ")} time. </> : "Without a day it stays a draft. "}{connected ? "PitchGix puts it on Google then." : "This business is not connected to Google, so we remind you then and you put it up by hand."}</p>
          <div className="grid gap-2">
            <GlowButton type="button" onClick={() => save("schedule")} disabled={!!busy || !check.ok || !!wrong.length || !day || !time} className="w-full text-sm"><Icon name="calendar" size={15} />{busy === "schedule" ? "Saving…" : "Put it on the calendar"}</GlowButton>
            <div className={cx("grid gap-2", connected && "grid-cols-2")}>
              <Button type="button" variant="secondary" disabled={!!busy || !typed} onClick={() => save("draft")}>{busy === "draft" ? "Saving…" : "Save draft"}</Button>
              {connected && <Button type="button" variant="secondary" disabled={!!busy || !check.ok || !!wrong.length} onClick={() => save("now")}>{busy === "now" ? "Publishing…" : "Publish now"}</Button>}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
