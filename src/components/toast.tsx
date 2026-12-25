"use client";
// Corner messages for results: success, error, warning, info. They leave by themselves
// (errors stay longer), pause while the mouse is on them, and can be closed.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ToastTone = "ok" | "error" | "warning" | "info";
type Toast = { id: number; text: string; tone: ToastTone; title?: string; action?: { label: string; run: () => void }; ms?: number };
const EVENT = "pgx-toast", CLOSE = "pgx-toast-close";
let seq = 0;

/** Shows a corner message from anywhere on the client. */
export function toast(text: string, tone: ToastTone = "ok", title?: string) {
  if (typeof window === "undefined" || !text) return;
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: { id: ++seq, text, tone, title } }));
}
toast.success = (text: string, title?: string) => toast(text, "ok", title);
toast.error = (text: string, title?: string) => toast(text, "error", title);
toast.warning = (text: string, title?: string) => toast(text, "warning", title);
toast.info = (text: string, title?: string) => toast(text, "info", title);

/** A message with one button, such as Undo. Returns a function that takes it away again. */
toast.action = (text: string, o: { label: string; run: () => void; title?: string; ms?: number }) => {
  const id = ++seq;
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: { id, text, tone: "ok", title: o.title, action: { label: o.label, run: o.run }, ms: o.ms } }));
  return () => { window.dispatchEvent(new CustomEvent<number>(CLOSE, { detail: id })); };
};

const LOOK: Record<ToastTone, { title: string; color: string; path: string }> = {
  ok: { title: "Done", color: "bg-emerald-500", path: "M20 6 9 17l-5-5" },
  error: { title: "Something went wrong", color: "bg-[#ef4444]", path: "M12 7v6M12 17h.01" },
  warning: { title: "Please check", color: "bg-amber-400", path: "M12 7v6M12 17h.01" },
  info: { title: "Note", color: "bg-brand-500", path: "M12 11v6M12 7h.01" },
};
const life = (t: Toast) => t.ms ?? Math.min(12_000, (t.tone === "error" ? 6500 : t.tone === "warning" ? 5000 : 3500) + t.text.length * 40);

function Item({ t, onClose }: { t: Toast; onClose: () => void }) {
  const look = LOOK[t.tone];
  const left = useRef(life(t));
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  const run = () => { clearTimeout(timer.current); started.current = Date.now(); timer.current = setTimeout(() => close.current(), left.current); };
  const pause = () => { clearTimeout(timer.current); left.current = Math.max(1500, left.current - (Date.now() - started.current)); };
  useEffect(() => {
    started.current = Date.now();
    timer.current = setTimeout(() => close.current(), left.current);
    return () => clearTimeout(timer.current);
  }, []);
  const urgent = t.tone === "error" || t.tone === "warning";
  return (
    <div role={urgent ? "alert" : "status"} onAnimationEnd={(e) => { e.currentTarget.style.animation = "none"; }} onMouseEnter={pause} onMouseLeave={run} onFocus={pause} onBlur={run}
      className="pgx-toast pointer-events-auto relative flex w-[22rem] max-w-[calc(100vw-2rem)] items-start gap-3 overflow-hidden rounded-xl border border-white/10 bg-[#0f172a] py-3 pl-4 pr-10 text-sm text-white shadow-[0_18px_36px_-12px_rgb(2_6_23/.6)]">
      <span className={`absolute inset-y-0 left-0 w-1 ${look.color}`} aria-hidden />
      <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${look.color}`} aria-hidden>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={t.tone === "warning" ? "#1f2937" : "#fff"} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d={look.path} /></svg>
      </span>
      <div className="min-w-0">
        <p className="font-semibold">{t.title || look.title}</p>
        <p className="mt-0.5 break-words text-[0.8125rem] leading-snug text-[#cbd5e1]">{t.text}</p>
        {t.action && <button type="button" onClick={() => { t.action!.run(); onClose(); }} className="mt-2 rounded-lg border border-white/40 px-3 py-1 text-[0.8125rem] font-semibold text-white hover:bg-white/15">{t.action.label}</button>}
      </div>
      <button type="button" onClick={onClose} aria-label="Close message"
        className="absolute right-2 top-2 grid size-6 place-items-center rounded-md text-[#94a3b8] hover:bg-white/10 hover:text-white">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </div>
  );
}

/** The dialog on top, if one is open. Everything outside it is blurred and cannot be clicked. */
function topDialog(): Element | null {
  const open = [...document.querySelectorAll("dialog:modal")];
  if (open.length < 2) return open[0] ?? null;
  return document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("dialog:modal") ?? open.at(-1)!;
}
/** Puts the messages in front of everything: inside the top dialog, so they can be clicked, and in the browser's top layer. */
function bringUp(box: HTMLElement, fresh: boolean) {
  const host = topDialog() ?? document.body;
  if (box.parentNode !== host) host.append(box);
  else if (!fresh) return;
  if (box.matches(":popover-open")) box.hidePopover();
  box.showPopover();
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  const [box, setBox] = useState<HTMLElement | null>(null);
  const some = items.length > 0, last = items.at(-1)?.id;
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<Toast>).detail;
      setBox((b) => {
        if (b) return b;
        const el = document.createElement("div");
        el.popover = "manual";
        el.className = "pgx-toasts";
        el.setAttribute("aria-live", "polite");
        return el;
      });
      // the same message twice in a row (double click) shows once
      setItems((xs) => (!t.action && xs.some((x) => x.text === t.text && x.tone === t.tone) ? xs : [...xs.slice(-3), t]));
    };
    const off = (e: Event) => setItems((xs) => xs.filter((x) => x.id !== (e as CustomEvent<number>).detail));
    window.addEventListener(EVENT, on);
    window.addEventListener(CLOSE, off);
    return () => { window.removeEventListener(EVENT, on); window.removeEventListener(CLOSE, off); };
  }, []);
  // a new message comes to the front; when a dialog opens or closes under it, it moves along
  useEffect(() => { if (box && last) bringUp(box, true); }, [box, last]);
  useEffect(() => {
    if (!box || !some) return;
    const watch = new MutationObserver(() => bringUp(box, false));
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    return () => { watch.disconnect(); box.remove(); };
  }, [box, some]);
  return box && createPortal(items.map((t) => <Item key={t.id} t={t} onClose={() => setItems((xs) => xs.filter((x) => x.id !== t.id))} />), box);
}
