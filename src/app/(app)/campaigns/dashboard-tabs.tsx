import Link from "next/link";
import { cx } from "@/components/ui";

/** The User Dashboard: the campaigns the person created. */
export const MINE = "/campaigns";
/** The Admin Dashboard: every user's campaigns. */
export const EVERYONE = "/campaigns/link/all";
const TABS = [[MINE, "My Campaigns"], [EVERYONE, "All Campaigns"]] as const;

/** The dashboard a campaign is listed on. Only admins are told who created it. */
export const dashboardOf = (viewerId: string, creator: { id: string } | null | undefined) => (creator === undefined || creator?.id === viewerId ? MINE : EVERYONE);

/** Switches between the two dashboards. Shown to admins only. */
export function DashboardTabs({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <nav aria-label="Dashboards" className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={on === href ? "page" : undefined}
          className={cx("-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium", on === href ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}>{label}</Link>
      ))}
    </nav>
  );
}
