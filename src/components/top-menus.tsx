"use client";
// Top-right of the app: the notification bell and the account menu.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { ConfirmForm } from "@/components/forms";
import { cx } from "@/components/ui";
import {
  clearReadNotifications, loadNotifications, markAllNotificationsRead, markNotificationRead,
  type NotificationFeed, type NotificationItem,
} from "@/app/(app)/notifications-actions";

/** Open/close a dropdown: closes on outside click and on Escape. */
function useDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // a click in the confirm popup (e.g. "Sign out?") must not close the menu: its form would leave
    // the page before the confirm submits it, and nothing would happen
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element;
      if (!ref.current?.contains(target) && !target.closest?.("dialog[open]")) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return { open, setOpen, ref };
}

const iconButton = "relative grid size-10 place-items-center rounded-xl border border-slate-200 bg-surface text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900";

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("absolute right-0 top-12 z-40 rounded-2xl border border-line bg-surface shadow-[0_12px_40px_rgb(15_23_42/.16)]", className)}>{children}</div>;
}

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

const KIND_ICON: Record<string, "reply" | "alert" | "audit" | "link" | "bell"> = { reply: "reply", mailbox_error: "alert", gmb_issue: "audit", link_campaign: "link", rank: "bell", mail: "alert" };

export function NotificationBell() {
  const { open, setOpen, ref } = useDropdown();
  const router = useRouter();
  const [feed, setFeed] = useState<NotificationFeed>({ unread: 0, items: [] });
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try { setFeed(await loadNotifications()); setLoaded(true); } catch { /* signed out or offline: keep the last state */ }
  }, []);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 60_000);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => { clearTimeout(first); clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [refresh]);

  async function openItem(n: NotificationItem) {
    setOpen(false);
    if (!n.read) {
      setFeed((f) => ({ unread: Math.max(0, f.unread - 1), items: f.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)) }));
      markNotificationRead(n.id).catch(() => {});
    }
    if (n.href) router.push(n.href);
  }

  async function readAll() {
    setFeed((f) => ({ unread: 0, items: f.items.map((x) => ({ ...x, read: true })) }));
    await markAllNotificationsRead();
  }

  async function clearRead() {
    setFeed((f) => ({ ...f, items: f.items.filter((x) => !x.read) }));
    await clearReadNotifications();
  }

  return (
    <div ref={ref} className="relative">
      <button type="button" className={iconButton} aria-label={feed.unread ? `Notifications, ${feed.unread} unread` : "Notifications"}
        aria-expanded={open} onClick={() => { setOpen(!open); if (!open) refresh(); }}>
        <Icon name="bell" size={18} />
        {feed.unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[0.6875rem] font-semibold text-white ring-2 ring-canvas">
            {feed.unread > 99 ? "99+" : feed.unread}
          </span>
        )}
      </button>
      {open && (
        <Panel className="w-[min(380px,calc(100vw-2rem))] max-sm:-right-[50px]">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold text-slate-900">Notifications</p>
            {feed.unread > 0 && <button type="button" onClick={readAll} className="text-xs font-medium text-brand-700 hover:underline">Mark all as read</button>}
          </div>
          <ul className="max-h-[420px] overflow-y-auto">
            {!loaded && <li className="px-4 py-6 text-center text-sm text-slate-500">Loading…</li>}
            {loaded && !feed.items.length && (
              <li className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-slate-700">You are all caught up</p>
                <p className="mt-1 text-xs text-slate-500">New replies, mailbox problems and issues assigned to you show up here.</p>
              </li>
            )}
            {feed.items.map((n) => (
              <li key={n.id} className="border-b border-line last:border-b-0">
                <button type="button" onClick={() => openItem(n)} className={cx("flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50", !n.read && "bg-brand-50/40")}>
                  <span className={cx("mt-0.5 grid size-8 shrink-0 place-items-center rounded-full", n.kind === "mailbox_error" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600")}>
                    <Icon name={KIND_ICON[n.kind] ?? "bell"} size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx("block text-sm", n.read ? "text-slate-700" : "font-semibold text-slate-900")}>{n.title}</span>
                    {n.body && <span className="mt-0.5 block truncate text-xs text-slate-500">{n.body}</span>}
                    <span className="mt-1 block text-[0.6875rem] text-slate-400">{ago(n.at)}</span>
                  </span>
                  {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5">
            <Link href="/account#notifications" onClick={() => setOpen(false)} className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline"><Icon name="settings" size={13} />Choose what you get</Link>
            {feed.items.some((x) => x.read) && <button type="button" onClick={clearRead} className="text-xs text-slate-500 hover:text-slate-800 hover:underline">Clear read</button>}
          </div>
        </Panel>
      )}
    </div>
  );
}

export function AccountMenu({ name, email, role, teamName, twoStep, themes, reports }: { name: string; email: string; role: "admin" | "member"; teamName: string | null; twoStep: boolean; themes: boolean; /** has a tool that makes client reports */ reports: boolean }) {
  const { open, setOpen, ref } = useDropdown();
  const initials = name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
  const item = "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-900";
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Account menu"
        className="grid size-10 place-items-center rounded-full bg-btn text-sm font-semibold text-btn-fg ring-2 ring-transparent transition hover:ring-brand-200">
        {initials}
      </button>
      {open && (
        <Panel className="w-72 p-1.5">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
            <p className="truncate text-xs text-slate-500">{email}</p>
            <p className="mt-1 text-[0.6875rem] text-slate-500">{role === "admin" ? "Admin" : teamName ? `${teamName} team` : "No team yet"} · two-step sign-in {twoStep ? "on" : "off"}</p>
          </div>
          <div className="my-1 border-t border-line" />
          <Link href="/account" className={item} onClick={() => setOpen(false)}><Icon name="user" size={16} />Profile and security</Link>
          {reports && <Link href="/account?tab=branding" className={item} onClick={() => setOpen(false)}><Icon name="image" size={16} />Report branding</Link>}
          {themes && <Link href="/appearance" className={item} onClick={() => setOpen(false)}><Icon name="palette" size={16} />Appearance</Link>}
          {role === "admin" && <Link href="/settings" className={item} onClick={() => setOpen(false)}><Icon name="settings" size={16} />Workspace settings</Link>}
          {role === "admin" && <Link href="/team" className={item} onClick={() => setOpen(false)}><Icon name="team" size={16} />Team</Link>}
          {/* a full page load: the landing page has its own security headers (its map needs them) */}
          <a href="/home" className={item}><Icon name="home" size={16} />PitchGix home page</a>
          <div className="my-1 border-t border-line" />
          <ConfirmForm action="/logout" confirm={{ title: "Sign out of PitchGix?", message: "You will need to sign in again on this browser.", confirmLabel: "Sign out", tone: "danger" }}>
            <button className={cx(item, "text-red-700 hover:bg-red-50 hover:text-red-800")}><Icon name="logout" size={16} />Sign out</button>
          </ConfirmForm>
        </Panel>
      )}
    </div>
  );
}
