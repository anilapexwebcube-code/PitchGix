"use client";
// Campaign wizard: the steps, the state they share and the buttons at the bottom.
// Every step reads and changes the shared state through useWizard().
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/confirm";
import { Icon } from "@/components/icons";
import { Button, Card, Notice, cx } from "@/components/ui";
import { BusinessSetupStep } from "./business-setup";
import { CampaignStrategyStep } from "./campaign-strategy";
import type { Listing } from "./lookup";
import { LaunchDone, LaunchPopup, ReviewStep, reviewCampaign } from "./review-launch";
import { NEW_STRATEGY, checkStrategy, readStrategy, summarise, type Issue, type Strategy } from "./strategy-data";
import { EMPTY, checkBusiness, parseDraft, readDraft, watchDraft, writeDraft, type BusinessSetup } from "./wizard-data";

export type Media = { id: string; url: string; name: string; size: number };
export type MediaSet = { logo: Media[]; video: Media[]; gallery: Media[] };
const NO_MEDIA: MediaSet = { logo: [], video: [], gallery: [] };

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

function Stepper({ step, reached, wrong, launched, go }: { step: number; reached: number; wrong: boolean[]; launched: boolean; go: (n: number) => void }) {
  return (
    <ol aria-label="Steps" className="mb-7 flex max-lg:justify-between lg:items-center">
      {STEPS.map((title, i) => {
        const state = launched ? "done" : i === step ? "on" : i < reached && wrong[i] ? "wrong" : i < step ? "done" : "next";
        return (
          <li key={title} className={cx("flex items-center max-lg:flex-1 max-lg:justify-center", i < 2 && "lg:flex-1")}>
            <button type="button" disabled={launched || i > reached} aria-current={i === step ? "step" : undefined} onClick={() => go(i)} className="flex shrink-0 items-center gap-3 rounded-lg max-lg:flex-col max-lg:gap-2">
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

export function CampaignWizard() {
  const router = useRouter();
  const ask = useConfirm();
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [business, setBusiness] = useState(EMPTY);
  const [media, setAllMedia] = useState(NO_MEDIA);
  const [checked, setChecked] = useState(false);
  const [strategy, setStrategy] = useState(NEW_STRATEGY);
  const [cleanStrategy, setCleanStrategy] = useState(NEW_STRATEGY);
  const [strategyChecked, setStrategyChecked] = useState(false);
  const [tried, setTried] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [launched, setLaunched] = useState(false);
  /** The business last picked on the map, and what the form held when it was last filled or saved. */
  const [picked, setPicked] = useState<Listing | null>(null);
  const [clean, setClean] = useState(EMPTY);
  /** Shown in the button bar: a corner message would cover the buttons. */
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  /** When the draft that belongs to this form was saved. Saving over any other draft asks first. */
  const [ownDraft, setOwnDraft] = useState("");
  const draft = parseDraft(useSyncExternalStore(watchDraft, readDraft, () => ""));

  // the open month tab is not a change worth a warning
  const plan = (s: Strategy) => JSON.stringify({ ...s, active: "" });
  const edited = JSON.stringify(business) !== JSON.stringify(clean) || plan(strategy) !== plan(cleanStrategy);
  const hasMedia = Object.values(media).some((x) => x.length);
  const blank = !hasMedia && JSON.stringify(business) === JSON.stringify(EMPTY);
  const errors = checked ? checkBusiness(business) : {};
  const strategyIssues = strategyChecked ? checkStrategy(strategy, business) : [];
  const wrong = Object.keys(errors).length;
  const review = reviewCampaign(strategy, business), stops = review.problems.length + (review.short ? 1 : 0);
  const message = step === 0 && wrong ? { text: `${wrong} field${wrong === 1 ? " needs" : "s need"} your attention.`, bad: true } : step === 1 && strategyIssues.length ? { text: `${strategyIssues[0].text}${strategyIssues.length > 1 ? ` (and ${strategyIssues.length - 1} more)` : ""}`, bad: true } : step === 2 && tried && stops ? { text: `Fix ${stops} problem${stops === 1 ? "" : "s"} before launch.`, bad: true } : note;

  // Next.js keeps this page and its state when another page opens, so unsaved work and preview files are still here on
  // the way back. After a launch, or when the person chose to leave without saving, the next visit starts empty.
  const leaving = useRef(false);
  const onHide = useRef(() => {});
  useEffect(() => { onHide.current = () => { if (launched || leaving.current) reset(); leaving.current = false; }; });
  useEffect(() => () => onHide.current(), []);
  // closing or reloading the tab does lose it
  const unsaved = !launched && (edited || hasMedia);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const load = (b: BusinessSetup) => { setBusiness(b); setClean(b); setChecked(false); };
  const setMedia = (kind: keyof MediaSet, items: Media[]) => {
    media[kind].filter((m) => !items.some((x) => x.id === m.id)).forEach((m) => URL.revokeObjectURL(m.url));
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
    if (!(await ask({ title: "Clear the whole form?", message: "Every field, image and video on this step is removed. A draft you saved is kept.", confirmLabel: "Clear all", tone: "danger" }))) return;
    Object.values(media).flat().forEach((m) => URL.revokeObjectURL(m.url));
    setAllMedia(NO_MEDIA);
    load(EMPTY);
    setReached(0);
    setNote(null);
  }
  async function cancel() {
    if ((edited || hasMedia) && !(await ask({ title: "Leave without saving?", message: "Changes since your last saved draft are lost.", confirmLabel: "Leave", cancelLabel: "Keep editing", tone: "danger" }))) return;
    leaving.current = true;
    router.push("/campaigns");
  }
  async function save() {
    if (draft && draft.savedAt !== ownDraft && !(await ask({ title: "Replace your saved draft?", message: `This browser keeps one draft. The one${draft.business.name ? ` for "${draft.business.name}"` : ""} from ${new Date(draft.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} will be replaced by this campaign.`, confirmLabel: "Replace draft", tone: "danger" }))) return;
    if (!writeDraft(business, strategy)) return setNote({ text: "This browser did not allow the draft to be stored.", bad: true });
    setOwnDraft(parseDraft(readDraft())?.savedAt ?? "");
    setClean(business);
    setCleanStrategy(strategy);
    setNote({ text: hasMedia ? "Draft saved in this browser, without images and video." : "Draft saved in this browser." });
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
  function launch() {
    setNote(null);
    setTried(stops > 0);
    if (!stops) return setLaunching(true);
    show("checks");
  }
  function finish() {
    setStrategy((s) => ({ ...s, balance: s.balance - summarise(s, business).credits }));
    setLaunching(false);
    setLaunched(true);
    window.scrollTo({ top: 0 });
  }
  /** An empty wizard. Only the sample balance carries over. */
  function reset() {
    const fresh = { ...NEW_STRATEGY, balance: strategy.balance };
    Object.values(media).flat().forEach((m) => URL.revokeObjectURL(m.url));
    setAllMedia(NO_MEDIA);
    load(EMPTY);
    setPicked(null);
    setOwnDraft("");
    setStrategy(fresh);
    setCleanStrategy(fresh);
    setStrategyChecked(false);
    setLaunched(false);
    setStep(0);
    setReached(0);
    setNote(null);
  }
  function restart() {
    reset();
    window.scrollTo({ top: 0 });
  }

  return (
    <Ctx.Provider value={{ business, update: (change) => setBusiness((b) => ({ ...b, ...change })), fill, media, setMedia, errors, strategy, setStrategy, strategyIssues, goTo, clear, blank, fillAgain: picked && (() => void fill(picked)) }}>
      <Stepper step={step} reached={reached} wrong={[!!Object.keys(checkBusiness(business)).length, !!checkStrategy(strategy, business).length]} launched={launched} go={go} />
      {draft && blank && step === 0 && (
        <div className="mb-6">
          <Notice>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>You have a saved draft{draft.business.name ? ` for "${draft.business.name}"` : ""} from {new Date(draft.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.</span>
              <span className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => writeDraft(null)}>Discard</Button>
                <Button size="sm" onClick={() => { const saved = readStrategy(draft.strategy); load(draft.business); setOwnDraft(draft.savedAt); setStrategy(saved); setCleanStrategy(saved); }}>Continue draft</Button>
              </span>
            </div>
          </Notice>
        </div>
      )}

      <Card padded={false}>
        {launched ? <LaunchDone restart={restart} /> : step === 0 ? <BusinessSetupStep /> : step === 1 ? <CampaignStrategyStep /> : <ReviewStep />}

        {!launched && <div className="sticky bottom-0 z-10 border-t border-line bg-surface px-5 py-4">
          <p role="status" className={cx("text-sm", message && "mb-3", message?.bad ? "text-red-700" : "text-slate-600")}>{message?.text}</p>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" onClick={step ? () => go(step - 1) : cancel}><Icon name="arrowRight" size={15} className="rotate-180" />{step ? "Back" : "Cancel"}</Button>
            <div className="ml-auto flex flex-wrap items-center gap-2.5">
              <Button variant="secondary" onClick={save} disabled={blank}>Save Draft</Button>
              {step < 2 ? <Button onClick={() => go(step + 1)}>Next Step<Icon name="arrowRight" size={15} /></Button> : <Button onClick={launch}><Icon name="send" size={15} />Launch Campaign</Button>}
            </div>
          </div>
        </div>}
      </Card>
      {launching && <LaunchPopup onClose={() => setLaunching(false)} onDone={finish} />}
    </Ctx.Provider>
  );
}
