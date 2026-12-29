// How many grid credits are left this month.
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { credits } from "@/lib/gmb/grid/credits";

export async function CreditsLine() {
  const [u, c] = await Promise.all([requireTool("gmb_grid_scan"), credits()]);
  const n = (x: number) => x.toLocaleString("en-IN");
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-slate-600">
      <span className="font-semibold text-slate-900">Grid credits</span>
      {c.left == null ? <span>{n(c.used)} used this month. No limit is set.</span>
        : <span><b className="tabular-nums text-slate-900">{n(c.left - c.extra)}</b> of {n(c.limit)} left this month{c.extra > 0 && <>, and <b className="tabular-nums text-slate-900">{n(c.extra)}</b> extra</>}. Back to {n(c.limit)} on {c.resets.toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" })}.</span>}
      {u.role === "admin" && <Link href="/settings#grid-credits" className="ml-auto text-xs font-medium text-brand-700 hover:underline">Change the limit</Link>}
    </p>
  );
}

/** The same in one short line, for the top of the map pages. */
export async function CreditsText() {
  const u = await requireTool("gmb_grid_scan"), c = await credits(); // in this order: the date may only be read during a request
  const n = (x: number) => x.toLocaleString("en-IN");
  return (
    <p className="text-slate-500">
      {c.left == null ? `${n(c.used)} grid credits used this month`
        : <><b className="font-semibold tabular-nums text-slate-900">{n(c.left - c.extra)}</b> of {n(c.limit)} grid credits left{c.extra > 0 && ` and ${n(c.extra)} extra`}, back to {n(c.limit)} on {c.resets.toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" })}</>}
      {u.role === "admin" && <Link href="/settings#grid-credits" className="ml-3 font-medium text-brand-700 hover:underline">Change the limit</Link>}
    </p>
  );
}
