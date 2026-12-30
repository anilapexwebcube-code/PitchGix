// How many grid credits the team has left.
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { credits, type Credits } from "@/lib/gmb/grid/credits";

const n = (x: number) => x.toLocaleString("en-IN");
const Left = ({ c }: { c: Credits }) => c.left == null ? <>No limit on grid credits</> : (
  <>
    <b className="font-semibold tabular-nums text-slate-900">{n(c.left)}</b> grid {c.left === 1 ? "credit" : "credits"} left
    {c.month > 0 && <>, {c.extra > 0 && `${n(c.month)} of them `}until {c.resets.toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" })}</>}
  </>
);
const More = ({ c, className }: { c: Credits; className: string }) => (c.left == null ? null : <Link href="/credits" className={`font-medium text-brand-700 hover:underline ${className}`}>Get more</Link>);

export async function CreditsLine() {
  const u = await requireTool("gmb_grid_scan"), c = await credits(u.id); // in this order: the date may only be read during a request
  return <p className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-slate-600"><span><Left c={c} /></span><More c={c} className="ml-auto text-xs" /></p>;
}

/** The same in one short line, for the top of the map pages. */
export async function CreditsText() {
  const u = await requireTool("gmb_grid_scan"), c = await credits(u.id);
  return <p className="text-slate-500"><Left c={c} /><More c={c} className="ml-3" /></p>;
}
