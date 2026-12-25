"use client";
// The Compose button and the place its windows open. The windows (with the editor) are only downloaded when someone
// opens one. They live in the app frame, so they stay open while the user goes to other pages. Send can be undone for a
// few seconds: the email waits on the server, and the engine sends it if the browser is closed in the meantime.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { openDraftAction } from "@/app/(app)/inbox/mail-actions";
import { NEW_BULK, NEW_OPTIONS, UNDO_SECONDS, type Draft } from "@/lib/webmail/shared";
import { Icon, SIDE_ICON } from "./icons";
import { toast } from "./toast";
import { buttonClass, cx } from "./ui";

const EVENT = "pgx-compose";
const Window = dynamic(() => import("./compose-window").then((m) => m.ComposeWindow), { ssr: false });
const MAX_WINDOWS = 3;

type Ask = { from?: HTMLElement | null; to?: string; draftId?: string; draft?: Draft; note?: string };
/** Opens a window: an empty one, one to `to`, or a saved draft. */
export const openCompose = (o: Ask = {}) => window.dispatchEvent(new CustomEvent<Ask>(EVENT, { detail: o }));

/** `rail`: the small one on the collapsed menu. */
export function ComposeButton({ rail, big }: { rail?: boolean; big?: boolean }) {
  return (
    <button type="button" data-closes-menu aria-haspopup="dialog" aria-label="Compose a new email" data-tip={rail ? "Compose" : undefined}
      onClick={(e) => openCompose({ from: e.currentTarget })}
      className={cx(buttonClass("primary"), rail ? "h-10 w-full shrink-0" : big ? "h-12 rounded-2xl px-6 text-[0.9375rem]" : "h-9 w-full")}>
      <Icon name="compose" size={rail || big ? SIDE_ICON : 16} />
      {/* empty label: SideTip shows the name when the menu is an icon rail */}
      {rail ? <span className="pgx-side-label" /> : "Compose"}
    </button>
  );
}

/** Compose for many people at once. */
export function BulkButton({ children = "Write bulk email" }: { children?: ReactNode }) {
  return (
    <button type="button" aria-haspopup="dialog" onClick={(e) => openCompose({ from: e.currentTarget, draft: emptyDraft({ options: { ...NEW_OPTIONS, bulk: NEW_BULK } }) })} className={buttonClass("secondary")}>
      <Icon name="megaphone" size={15} />{children}
    </button>
  );
}

/** Compose with the address filled in. */
export function WriteTo({ to, children = "Write email", className }: { to: string; children?: ReactNode; className?: string }) {
  return (
    <button type="button" aria-haspopup="dialog" onClick={(e) => openCompose({ from: e.currentTarget, to })} className={className ?? buttonClass("primary")}>
      <Icon name="compose" size={15} />{children}
    </button>
  );
}

// ---------- the copy in this browser, for what the server does not have yet ----------
const local = (userId: string) => `pgx-compose:${userId}`;
export function keepLocal(userId: string, d: Draft) { try { localStorage.setItem(`${local(userId)}:${d.id}`, JSON.stringify(d)); } catch { /* private mode or full */ } }
export function dropLocal(userId: string, id: string) { try { localStorage.removeItem(`${local(userId)}:${id}`); } catch { /* private mode */ } }
const text = (html: string) => html.replace(/<img\b[^>]*>/gi, " picture ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim();
export const hasText = (d: Draft) => !!([d.to, d.cc, d.bcc].some((x) => x.replace(/[,\s]/g, "")) || d.options.bulk?.lists.length || d.subject.trim() || text(d.html) || d.files.length);
export const emptyDraft = (v: Partial<Draft> = {}): Draft => ({ id: crypto.randomUUID(), mailboxId: "", to: "", cc: "", bcc: "", subject: "", html: "", options: NEW_OPTIONS, files: [], ...v });

/** An email that was being written when the browser closed or could not reach the server. */
function leftBehind(userId: string, open: string[]): Draft | null {
  try {
    const keys = Object.keys(localStorage).filter((k) => k === local(userId) || k.startsWith(`${local(userId)}:`));
    for (const k of keys) {
      const d = JSON.parse(localStorage.getItem(k) || "null") as Partial<Draft> | null;
      if (d && typeof d.id === "string" && open.includes(d.id)) continue;
      localStorage.removeItem(k);
      if (!d || typeof d.id !== "string") continue;
      const str = (v: unknown) => (typeof v === "string" ? v : "");
      const draft = emptyDraft({ id: d.id, mailboxId: str(d.mailboxId), to: str(d.to), cc: str(d.cc), bcc: str(d.bcc), subject: str(d.subject), html: str(d.html), options: { ...NEW_OPTIONS, ...d.options }, files: Array.isArray(d.files) ? d.files : [] });
      if (hasText(draft)) return draft;
    }
  } catch { /* no storage, or not ours */ }
  return null;
}

type Open = { draft: Draft; small: boolean; big: boolean; note?: string; call: number };

export function ComposeHost({ userId }: { userId: string }) {
  const router = useRouter();
  const [windows, setWindows] = useState<Open[]>([]);
  const list = useRef(windows), from = useRef<HTMLElement | null>(null), waiting = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; hide: () => void }>());
  useEffect(() => { list.current = windows; });

  const show = useCallback((draft: Draft, note?: string) => {
    setWindows((ws) => {
      if (ws.some((w) => w.draft.id === draft.id)) return ws.map((w) => (w.draft.id === draft.id ? { ...w, small: false, call: w.call + 1 } : w));
      // the ones that no longer fit beside it become small
      const room = Math.max(1, Math.floor((innerWidth - 32) / 624));
      return [...ws.map((w, i) => (ws.length - i >= room ? { ...w, small: true, big: false } : { ...w, big: false })), { draft, small: false, big: false, note, call: 1 }];
    });
  }, []);

  useEffect(() => {
    const on = async (e: Event) => {
      const a = (e as CustomEvent<Ask>).detail ?? {};
      from.current = a.from ?? null;
      const open = list.current;
      const same = open.find((w) => w.draft.id === (a.draftId ?? a.draft?.id));
      if (same) return show(same.draft);
      if (open.length >= MAX_WINDOWS) { toast.info(`${MAX_WINDOWS} emails are open. Send or close one first.`); return show(open[open.length - 1].draft); }
      if (a.draft) return show(a.draft, a.note);
      if (a.draftId) {
        const d = await openDraftAction(a.draftId).catch(() => null);
        if (!d) { toast.error("This draft could not be opened. It may have been sent already."); router.refresh(); return; }
        router.refresh(); // a planned email is a draft again
        return show(d);
      }
      if (a.to) return show(emptyDraft({ to: a.to }));
      show(leftBehind(userId, open.map((w) => w.draft.id)) ?? emptyDraft());
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [router, show, userId]);

  const send = useCallback(async (d: Draft) => {
    waiting.current.get(d.id)?.hide();
    waiting.current.delete(d.id);
    let error = "";
    try {
      const r = await fetch("/api/mail/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: d.id }) });
      const j = (await r.json()) as { ok?: boolean; message?: string; error?: string };
      if (!r.ok) throw new Error(); // the server did not try: the email still waits, and the engine sends it
      if (j.ok) { if (j.message) toast.success(j.message, "Sent"); } else error = j.error || "The email did not go out.";
    } catch { toast.info("PitchGix could not be reached. Your email is saved and goes out as soon as the server gets to it."); }
    if (error) { toast.error(error, "The email did not go out"); show({ ...d, error }); }
    router.refresh();
  }, [router, show]);

  // the page is closed before the undo time is over: send now
  useEffect(() => {
    const map = waiting.current;
    const leave = () => { for (const id of map.keys()) void fetch("/api/mail/send", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => undefined); };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);

  const close = (id: string) => { setWindows((ws) => ws.filter((w) => w.draft.id !== id)); router.refresh(); from.current?.focus({ preventScroll: true }); };

  function queued(d: Draft, at: string | null) {
    close(d.id);
    const undo = async () => {
      const w = waiting.current.get(d.id);
      clearTimeout(w?.timer);
      waiting.current.delete(d.id);
      const back = await openDraftAction(d.id).catch(() => null);
      if (back) { show(back); router.refresh(); } else toast.warning("This email has already gone out.");
    };
    if (at) { toast.action(`It goes out ${at}. You find it in Scheduled.`, { title: "Email scheduled", label: "Undo", run: () => void undo(), ms: 8000 }); return; }
    const hide = toast.action(`To ${d.to.replace(/[,\s]+$/, "")}`, { title: "Sending your email", label: "Undo", run: () => void undo(), ms: UNDO_SECONDS * 1000 + 500 });
    waiting.current.set(d.id, { hide, timer: setTimeout(() => void send(d), UNDO_SECONDS * 1000) });
  }

  function started(d: Draft, text: string, at: string | null) {
    close(d.id);
    toast.action(at ? `${text} The first one goes out ${at}.` : `${text} Each mailbox sends within its own hours and daily limit.`, { title: at ? "Bulk email planned" : "Bulk email started", label: "Open the report", run: () => router.push(`/campaigns/${d.id}`), ms: 15_000 });
  }

  // from the right edge, one next to the other
  const rightOf = (i: number) => windows.slice(0, i).reduce((n, w) => n + (w.small ? 288 : 608) + 16, 32);
  return windows.map((w, i) => {
    const set = (v: Partial<Open>) => setWindows((ws) => ws.map((x) => (x.draft.id === w.draft.id ? { ...x, ...v } : x)));
    return (
      <Window key={w.draft.id} userId={userId} start={w.draft} call={w.call} small={w.small} big={w.big} right={rightOf(i)} top={i === windows.length - 1} note={w.note}
        onSize={set} onClose={() => close(w.draft.id)} onQueued={queued} onStarted={started} />
    );
  });
}
