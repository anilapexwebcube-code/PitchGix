"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";
import { Icon, type IconName } from "./icons";

type Item = { href: string; label: string; icon: IconName; count?: "inbox" };
const NAV: Item[] = [
  { href: "/", label: "Dashboard", icon: "dashboard" },
  { href: "/campaigns", label: "Campaigns", icon: "campaigns" },
  { href: "/contacts", label: "Contacts", icon: "contacts" },
  { href: "/lists", label: "Lists", icon: "lists" },
  { href: "/templates", label: "Templates", icon: "templates" },
  { href: "/inbox", label: "Inbox", icon: "inbox", count: "inbox" },
  { href: "/reply-desk", label: "Reply Desk", icon: "replyDesk" },
  { href: "/deals", label: "Deals", icon: "deals" },
  { href: "/mailboxes", label: "Mailboxes", icon: "mailboxes" },
  { href: "/suppression", label: "Do-not-contact", icon: "block" },
];
const ADMIN: Item[] = [
  { href: "/team", label: "Team", icon: "team" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

/** Reads the current path, so the layout renders it inside <Suspense> (the path is request data on dynamic routes). */
export function Sidebar({ inbox }: { inbox?: number }) {
  return <SidebarNav path={usePathname()} inbox={inbox} />;
}

/** The nav itself; with path = null nothing is highlighted (used as the Suspense fallback). */
export function SidebarNav({ path, inbox = 0 }: { path: string | null; inbox?: number }) {
  const active = (href: string) => !!path && (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  const item = (n: Item) => {
    const on = active(n.href);
    const count = n.count === "inbox" ? inbox : 0;
    return (
      <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined}
        aria-label={count ? `${n.label}, ${count} need a reply` : n.label}
        className={cx("pgx-side-item relative flex h-10 items-center gap-3 rounded-[10px] px-3 text-sm transition-colors",
          on ? "bg-[rgb(59_140_255/.18)] font-medium text-white" : "text-slate-400 hover:bg-white/[.07] hover:text-white dark:text-[#94a3b8]")}>
        <Icon name={n.icon} className={on ? "text-[#6ea8ff]" : undefined} />
        <span className="pgx-side-label flex-1 truncate">{n.label}</span>
        {count > 0 && <span className="pgx-side-label rounded-full bg-[#006cd9] px-1.5 text-[11px] font-semibold leading-[18px] text-white tabular-nums">{count > 99 ? "99+" : count}</span>}
        {count > 0 && <span className="pgx-side-dot absolute right-2 top-2 size-2 rounded-full bg-[#3b8cff] ring-2 ring-[#0b0b0f]" />}
        <span className="pgx-tip">{n.label}{count ? ` · ${count}` : ""}</span>
      </Link>
    );
  };
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 px-3">
      {NAV.map(item)}
      <p className="pgx-side-label mb-1 mt-5 px-3 text-[11px] font-semibold uppercase tracking-wider text-[#64748b]">Admin</p>
      <div className="pgx-side-dot my-3 h-px bg-white/10" />
      {ADMIN.map(item)}
    </nav>
  );
}
