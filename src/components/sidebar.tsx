"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";

const NAV = [
  { href: "/", label: "Dashboard", icon: "◧" },
  { href: "/campaigns", label: "Campaigns", icon: "➤" },
  { href: "/contacts", label: "Contacts", icon: "☰" },
  { href: "/lists", label: "Lists", icon: "▤" },
  { href: "/templates", label: "Templates", icon: "✎" },
  { href: "/inbox", label: "Inbox", icon: "↩" },
  { href: "/deals", label: "Deals", icon: "◆" },
  { href: "/mailboxes", label: "Mailboxes", icon: "✉" },
  { href: "/suppression", label: "Do-not-contact", icon: "⦸" },
];
const ADMIN = [
  { href: "/team", label: "Team", icon: "◉" },
  { href: "/settings", label: "Settings", icon: "⚙" },
];

/** Reads the current path, so the layout renders it inside <Suspense> (the path is request data on dynamic routes). */
export function Sidebar() {
  return <SidebarNav path={usePathname()} />;
}

/** The nav itself; with path = null nothing is highlighted (used as the Suspense fallback). */
export function SidebarNav({ path }: { path: string | null }) {
  const active = (href: string) => !!path && (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  const item = (n: (typeof NAV)[number]) => (
    <Link key={n.href} href={n.href}
      className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
        active(n.href) ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white")}>
      <span className="w-4 text-center text-base leading-none">{n.icon}</span>{n.label}
    </Link>
  );
  return (
    <nav className="flex flex-1 flex-col gap-1 px-3">
      {NAV.map(item)}
      <p className="mb-1 mt-5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Admin</p>
      {ADMIN.map(item)}
    </nav>
  );
}
