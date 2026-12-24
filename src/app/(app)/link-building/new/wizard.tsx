"use client";
// Campaign wizard: the steps, the state they share and the buttons at the bottom.
// Every step reads and changes the shared state through useWizard().
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { sendJson, uploadImage, type Failed } from "../client";
import { canChange, launched, unsent } from "@/lib/link-building/status";
import type { Saved, SavedMedia } from "@/lib/link-building/store";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { Icon } from "@/components/icons";
import { Button, Card, EmptyState, LinkButton, Notice, cx } from "@/components/ui";
import { BusinessSetupStep } from "./business-setup";
import { CampaignStrategyStep } from "./campaign-strategy";
import type { Listing } from "./lookup";
import { ReviewStep, SubmitDone, SubmitPopup, reviewCampaign } from "./review-launch";
import { NEW_STRATEGY, checkStrategy, cityOpen, readStrategy, type Issue, type Strategy, type Terms } from "@/lib/link-building/strategy-data";
import type { LinkCampaignStatus } from "@/db/schema";
import { EMPTY, checkBusiness, parseDraft, readDraft, watchDraft, writeDraft, type BusinessSetup } from "@/lib/link-building/wizard-data";

/** An image or video in the form. `file` is there until it is stored with the campaign; `kept` marks a stored one. */
export type Media = { id: string; url: string; name: string; size: number; file?: File; kept?: boolean };
export type MediaSet = { logo: Media[]; video: Media[]; gallery: Media[] };
const NO_MEDIA: MediaSet = { logo: [], video: [], gallery: [] };
/** A campaign from the database, opened to edit. */
export type Opened = { id: string; revision: number; status: LinkCampaignStatus; /** why an admin sent it back */ rejectReason: string; paid: number; business: BusinessSetup; strategy: Strategy; media: SavedMedia[] };
const mediaOf = (id: string, list: SavedMedia[]): MediaSet => {
  const of = (kind: SavedMedia["kind"]) => list.filter((m) => m.kind === kind).map((m): Media => ({ id: m.id, name: m.name, size: m.size, url: `/api/link-campaigns/${id}/media/${m.id}`, kept: true }));
  return { logo: of("logo"), video: [], gallery: of("gallery") };
};
const free = (media: MediaSet) => Object.values(media).flat().forEach((m) => { if (!m.kept) URL.revokeObjectURL(m.url); });
/** Which files are in the form. */
const files = (media: MediaSet) => Object.values(media).flat().map((m) => m.id).join();

type Wizard = {
  business: BusinessSetup;
  update: (change: Partial<BusinessSetup>) => void;
  /** Fills Step 1 from a Google listing. Fields the listing has nothing for stay as they are. */
  fill: (from: Listing) => Promise<boolean>;
  media: MediaSet;
  setMedia: (kind: keyof MediaSet, items: Media[]) => void;
  errors: Record<string, string>;
  strategy: Strategy;
  setStrategy: (change: (s: Strategy) => Strategy) => void;
  /** Prices, limits, cities and the credits this campaign can use. */
  terms: Terms;
  /** Is the business's city in the posting network? */
  open: boolean;
  status: LinkCampaignStatus;
  /** Credits already used by this campaign. They count as available while it is edited. */
  paid: number;
  /** Adds credits; gives the reason when it did not work. Admins only. */
  topUp: ((amount: number) => Promise<string | null>) | null;
  /** What stops Step 2, once the review was opened. */
  strategyIssues: Issue[];
  /** Opens a step at a field, in the given month. */
  goTo: (step: number, field?: string, month?: string) => void;
  /** Clear All, and Fill Again with the business last picked (null when none was). */
  clear: () => void; blank: boolean;
  fillAgain: (() => void) | null;
};
const Ctx = createContext<Wizard | null>(null);
export function useWizard(): Wizard {
  const w = useContext(Ctx);
  if (!w) throw new Error("useWizard is for the steps inside <CampaignWizard>.");
  return w;
}

const STEPS = ["Business Setup", "Campaign Strategy", "Review & Launch"];

function Stepper({ step, reached, wrong, sent, go }: { step: number; reached: number; wrong: boolean[]; sent: boolean; go: (n: number) => void }) {
  return (
    <ol aria-label="Steps" className="mb-7 flex max-lg:justify-between lg:items-center">
      {STEPS.map((title, i) => {
        const state = sent ? "done" : i === step ? "on" : i < reached && wrong[i] ? "wrong" : i < step ? "done" : "next";
        return (
          <li key={title} className={cx("flex items-center max-lg:flex-1 max-lg:justify-center", i < 2 && "lg:flex-1")}>
            <button type="button" disabled={sent || i > reached} aria-current={i === step ? "step" : undefined} onClick={() => go(i)} className="flex shrink-0 items-center gap-3 rounded-lg max-lg:flex-col max-lg:gap-2">
              <span className={cx("grid size-9 place-items-center rounded-full text-sm font-semibold", state === "next" ? "border border-slate-300 bg-surface text-slate-600" : state === "wrong" ? "bg-amber-100 text-amber-800" : "bg-btn text-white", state === "on" && "ring-4 ring-brand-100")}>
                {state === "done" ? <Icon name="check" size={16} strokeWidth={3} /> : state === "wrong" ? <Icon name="alert" size={17} /> : i + 1}
              </span>
              <span className={cx("text-sm max-lg:text-center max-sm:text-xs", state === "on" ? "font-semibold text-slate-900" : "font-medium text-slate-600")}>{title}{state === "wrong" && <span className="sr-only"> (needs fixing)</span>}</span>
            </button>
            {i < 2 && <span aria-hidden className={cx("mx-4 h-px min-w-4 flex-1 max-lg:hidden", i < step ? "bg-btn" : "bg-slate-300")} />}
          </li>
        );
      })}
    </ol>
  );
}

/** `opened` is the campaign being edited; without it the wizard makes a new one. */
export function CampaignWizard({ opened, terms: now, admin, home, owner = null }: { opened: Opened | null; terms: Terms; admin: boolean; home: string; /** whose campaign an admin has open, if not their own */ owner?: string | null }) {
  const router = useRouter();
  const ask = useConfirm();
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [business, setBusiness] = useState(opened?.business ?? EMPTY);
  const [media, setAllMedia] = useState(() => (opened ? mediaOf(opened.id, opened.media) : NO_MEDIA));
  const [cleanMedia, setCleanMedia] = useState(media);
  /** The campaign in the database, once there is one. */
  const [record, setRecord] = useState<{ id: string; revision: number; status: LinkCampaignStatus; paid: number } | null>(opened);
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(false);
  const [strategy, setStrategy] = useState(opened?.strategy ?? NEW_STRATEGY);
  const [cleanStrategy, setCleanStrategy] = useState(strategy);
  const [strategyChecked, setStrategyChecked] = useState(false);
  const [tried, setTried] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** The campaign was just submitted, and the page that says so shows. */
  const [sent, setSent] = useState(false);
  /** The business last picked on the map, and what the form held when it was last filled or saved. */
  const [picked, setPicked] = useState<Listing | null>(null);
  const [clean, setClean] = useState(business);
  /** Shown in the button bar: a corner message would cover the buttons. */
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  /** The form came from the draft in this browser: saving moves it to the database. */
  const [fromBrowser, setFromBrowser] = useState(false);
  const draft = parseDraft(useSyncExternalStore(watchDraft, readDraft, () => ""));

  // the open month tab is not a change worth a warning
  const plan = (s: Strategy) => JSON.stringify({ ...s, active: "" });
  const edited = JSON.stringify(business) !== JSON.stringify(clean) || plan(strategy) !== plan(cleanStrategy);
  const hasMedia = Object.values(media).some((x) => x.length), newFiles = files(media) !== files(cleanMedia);
  // an admin can approve, reject or start it without a save, so its page may know better than the last save here
  const known = opened && record && opened.revision >= record.revision ? opened : record;
  const status = known?.status ?? "draft", paid = known?.paid ?? 0, editable = unsent(status);
  const terms: Terms = { ...now, balance: now.balance + paid }, open = cityOpen(terms, business.city);
  const blank = !hasMedia && JSON.stringify(business) === JSON.stringify(EMPTY);
  const errors = checked ? checkBusiness(business) : {};
  const strategyIssues = strategyChecked ? checkStrategy(strategy, business, terms) : [];
  const wrong = Object.keys(errors).length;
  const review = reviewCampaign(strategy, business, terms), stops = review.problems.length + (review.short && launched(status) ? 1 : 0);
  const message = step === 0 && wrong ? { text: `${wrong} field${wrong === 1 ? " needs" : "s need"} your attention.`, bad: true } : step === 1 && strategyIssues.length ? { text: `${strategyIssues[0].text}${strategyIssues.length > 1 ? ` (and ${strategyIssues.length - 1} more)` : ""}`, bad: true } : step === 2 && tried && stops ? { text: `Fix ${stops} problem${stops === 1 ? "" : "s"} before you ${editable ? "submit" : "save"}.`, bad: true } : note;

  const unsaved = !sent && (edited || newFiles);
  // a newer version from the database, saved here or by a teammate, takes the place of an unchanged form
  if (opened && record && opened.revision > record.revision && !unsaved && !sent) take(opened);

  // Next.js keeps this page and its state when another page opens, so unsaved work and preview files are still here on
  // the way back. With nothing unsaved, after submitting, or when the person chose to leave, the next visit starts afresh.
  const leaving = useRef(false);
  const onHide = useRef(() => {});
  useEffect(() => { onHide.current = () => { if (!unsaved || leaving.current) reset(); leaving.current = false; }; });
  useEffect(() => () => onHide.current(), []);
  // closing or reloading the tab does lose it
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  // a declaration, because take() above needs it while the page renders
  function load(b: BusinessSetup) { setBusiness(b); setClean(b); setChecked(false); }
  const setMedia = (kind: keyof MediaSet, items: Media[]) => {
    media[kind].filter((m) => !items.some((x) => x.id === m.id)).forEach((m) => { if (!m.kept) URL.revokeObjectURL(m.url); });
    setAllMedia((all) => ({ ...all, [kind]: items }));
  };

  async function fill(from: Listing) {
    const keys = Object.keys(from.fields) as (keyof BusinessSetup)[];
    const typed = keys.some((k) => JSON.stringify(business[k]) !== JSON.stringify(clean[k]));
    if (typed && !(await ask({ title: "Replace what you typed?", message: `The details of "${from.fields.name}" from Google Maps will replace what is in those fields. Fields Google has no details for, your images and video stay.`, confirmLabel: "Fill the form" }))) return false;
    setBusiness((b) => ({ ...b, ...from.fields }));
    setClean((c) => ({ ...c, ...from.fields }));
    setChecked(false);
    setPicked(from);
    setNote({ text: from.note });
    return true;
  }
  async function clear() {
    if (!(await ask({ title: "Clear the whole form?", message: "Every field, image and video on this step is removed. What you saved stays as it is until you save again.", confirmLabel: "Clear all", tone: "danger" }))) return;
    free(media);
    setAllMedia(NO_MEDIA);
    setBusiness(EMPTY);
    setChecked(false);
    if (!record) { setClean(EMPTY); setReached(0); }
    setNote(null);
  }
  async function cancel() {
    if (unsaved && !(await ask({ title: "Leave without saving?", message: "Changes since your last save are lost.", confirmLabel: "Leave", cancelLabel: "Keep editing", tone: "danger" }))) return;
    leaving.current = true;
    router.push(home);
  }
  /** Stores the campaign, then any new images. Gives its record, or null with the reason in the note. An edited draft (or a rejected campaign) saved from the review is done after that: back to the dashboard. */
  async function save(): Promise<Saved | null> {
    if (saving) return null;
    if (owner && !(await ask({ title: "Save changes to this campaign?", message: `It belongs to ${owner}. Your changes replace what is there, and are recorded in its activity history and the audit log.`, confirmLabel: "Save changes" }))) return null;
    setSaving(true);
    setNote(null);
    const r = await store();
    setSaving(false);
    if ("error" in r) { setNote({ text: r.error, bad: true }); return null; }
    if (opened && editable && step === 2) {
      toast.success(r.note);
      router.push(home);
    } else setNote({ text: r.note });
    return r.saved;
  }
  async function store(): Promise<{ saved: Saved; note: string } | Failed> {
    const kept = Object.values(media).flat().filter((m) => m.kept).map((m) => m.id);
    const input = { business, strategy, media: kept };
    const saved = record ? await sendJson<Saved>("PUT", `/api/link-campaigns/${record.id}`, { ...input, revision: record.revision }) : await sendJson<Saved>("POST", "/api/link-campaigns", input);
    if ("error" in saved) return saved;
    setRecord(saved);
    setClean(business);
    setCleanStrategy(strategy);
    if (fromBrowser) { writeDraft(null); setFromBrowser(false); }

    const next: MediaSet = { ...media };
    let failed = "";
    for (const kind of ["logo", "gallery"] as const) {
      next[kind] = [...media[kind]];
      for (const [i, m] of next[kind].entries()) {
        if (!m.file) continue;
        const up = await uploadImage(saved.id, kind, m.file);
        if ("error" in up) { failed = `${m.name}: ${up.error}`; continue; }
        next[kind][i] = mediaOf(saved.id, [up])[kind][0];
        URL.revokeObjectURL(m.url);
      }
    }
    setAllMedia(next);
    setCleanMedia({ ...next, logo: next.logo.filter((m) => m.kept), gallery: next.gallery.filter((m) => m.kept) });
    router.refresh();
    if (failed) return { error: `Saved, but an image was not. ${failed}` };
    return { saved, note: `${status === "draft" ? "Draft saved" : "Changes saved"}${media.video.length ? ", without the video file. Add a video link to keep one." : "."}` };
  }
  async function topUp(amount: number): Promise<string | null> {
    const r = await sendJson<{ balance: number }>("POST", "/api/link-campaigns/credits", { amount });
    if ("error" in r) return r.error;
    router.refresh();
    return null;
  }
  /** Goes to a field once it is on the page. */
  function show(field: string) {
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-field="${field}"]`);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center" });
    });
  }
  /** A step opened before opens freely; the review lists what is still wrong. Only the first pass through Step 1 is checked. */
  function go(to: number) {
    const first = Object.keys(checkBusiness(business))[0];
    if (first && step === 0 && to > reached) {
      setChecked(true);
      return show(first);
    }
    if (to === 2) { setChecked(true); setStrategyChecked(true); }
    setStep(to);
    setNote(null);
    setTried(false);
    setReached((r) => Math.max(r, to));
    window.scrollTo({ top: 0 });
  }
  function goTo(to: number, field?: string, month?: string) {
    go(to);
    if (month) setStrategy((s) => ({ ...s, active: month }));
    if (field) show(field);
  }
  function finish() {
    setNote(null);
    setTried(stops > 0);
    if (!stops) return editable ? setSubmitting(true) : void save();
    show("checks");
  }
  /** Saves the last changes, then submits what is in the database. */
  async function run(): Promise<string | null> {
    const stored = await store();
    if ("error" in stored) return stored.error;
    const done = await sendJson<Saved>("POST", `/api/link-campaigns/${stored.saved.id}/submit`);
    if ("error" in done) return done.error;
    setRecord(done);
    setSent(true);
    setSubmitting(false);
    router.refresh();
    window.scrollTo({ top: 0 });
    return null;
  }
  /** Shows a campaign as it is in the database. */
  function take(c: Opened) {
    setRecord({ id: c.id, revision: c.revision, status: c.status, paid: c.paid });
    load(c.business);
    setStrategy(c.strategy);
    setCleanStrategy(c.strategy);
    const saved = mediaOf(c.id, c.media);
    setAllMedia(saved);
    setCleanMedia(saved);
  }
  /** Back to the start: the campaign being edited as it was last saved, or an empty form. */
  function reset() {
    free(media);
    setPicked(null);
    setFromBrowser(false);
    setStrategyChecked(false);
    setSent(false);
    setSubmitting(false);
    setTried(false);
    setStep(0);
    setReached(0);
    setNote(null);
    if (opened) {
      load(clean);
      setStrategy(cleanStrategy);
      setAllMedia(cleanMedia);
      return;
    }
    setRecord(null);
    load(EMPTY);
    setStrategy(NEW_STRATEGY);
    setCleanStrategy(NEW_STRATEGY);
    setAllMedia(NO_MEDIA);
    setCleanMedia(NO_MEDIA);
  }
  function restart() {
    if (opened) return router.push("/link-building/new");
    reset();
    window.scrollTo({ top: 0 });
  }

  // submitted, and not just now: its user can only view it
  if (record && !sent && !canChange(status, admin)) {
    return <Card padded={false}><EmptyState title="This campaign was submitted" description="Only an admin can change it now. You can still follow its progress." action={<LinkButton href={`/link-building/${record.id}`}>View Campaign</LinkButton>} /></Card>;
  }

  return (
    <Ctx.Provider value={{ business, update: (change) => setBusiness((b) => ({ ...b, ...change })), fill, media, setMedia, errors, strategy, setStrategy, terms, open, status, paid, topUp: admin ? topUp : null, strategyIssues, goTo, clear, blank, fillAgain: picked && (() => void fill(picked)) }}>
      <Stepper step={step} reached={reached} wrong={[!!Object.keys(checkBusiness(business)).length, !!checkStrategy(strategy, business, terms).length]} sent={sent} go={go} />
      {!sent && opened && status === "rejected" && <div className="mb-6"><Notice tone="red"><b className="font-semibold">This campaign was rejected.</b> <span className="whitespace-pre-line break-words">{opened.rejectReason}</span></Notice></div>}
      {draft && blank && !record && step === 0 && (
        <div className="mb-6">
          <Notice>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>This browser has a saved draft{draft.business.name ? ` for "${draft.business.name}"` : ""} from {new Date(draft.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.</span>
              <span className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => writeDraft(null)}>Discard</Button>
                <Button size="sm" onClick={() => { const saved = readStrategy(draft.strategy); load(draft.business); setFromBrowser(true); setStrategy(saved); setCleanStrategy(saved); }}>Continue draft</Button>
              </span>
            </div>
          </Notice>
        </div>
      )}

      <Card padded={false}>
        {sent && record ? <SubmitDone id={record.id} restart={restart} /> : step === 0 ? <BusinessSetupStep /> : step === 1 ? <CampaignStrategyStep /> : <ReviewStep />}

        {!sent && <div className="sticky bottom-0 z-10 border-t border-line bg-surface px-5 py-4">
          <p role="status" className={cx("text-sm", message && "mb-3", message?.bad ? "text-red-700" : "text-slate-600")}>{message?.text}</p>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" onClick={step ? () => go(step - 1) : cancel}><Icon name="arrowRight" size={15} className="rotate-180" />{step ? "Back" : "Cancel"}</Button>
            <div className="ml-auto flex flex-wrap items-center gap-2.5">
              {(editable || step < 2) && <Button variant="secondary" onClick={() => void save()} disabled={blank || saving} aria-busy={saving}>{saving ? "Saving…" : status === "draft" ? "Save Draft" : "Save Changes"}</Button>}
              {step < 2 ? <Button onClick={() => go(step + 1)}>Next Step<Icon name="arrowRight" size={15} /></Button> : <Button onClick={finish} disabled={saving}><Icon name={editable ? "send" : "check"} size={15} />{editable ? "Submit for Approval" : saving ? "Saving…" : "Save Changes"}</Button>}
            </div>
          </div>
        </div>}
      </Card>
      {submitting && <SubmitPopup onClose={() => setSubmitting(false)} onSubmit={run} />}
    </Ctx.Provider>
  );
}
