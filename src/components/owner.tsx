// "Added by" for admins: the filter above a list, the name on a card or in a table, and groups of cards per user.
// Members never see any of it (their `owners` is null).
import type { ReactNode } from "react";
import Link from "next/link";
import { REMOVED_USER, userNames, type Owners } from "@/lib/owners";
import { isAdmin, type Viewer } from "@/lib/scope";
import { Td, cx } from "./ui";

/** A user's initials in a circle. */
export function Initials({ name, size = 20 }: { name: string; size?: number }) {
  const text = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
  return <span aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.42 }} className="grid shrink-0 place-items-center rounded-full bg-brand-100 font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">{text}</span>;
}

/** One pill per user. `params` are the page's other settings (search, tab, sort), kept when the user changes. */
export function OwnerFilter({ owners, path, params = {}, label = "Added by", allLabel = "All users", total, className }: {
  owners: Owners | null; path: string; params?: Record<string, string | undefined>; label?: string; className?: string;
  /** for a list that also has rows no user added */
  allLabel?: string; total?: number;
}) {
  if (!owners || (owners.list.length < 2 && !owners.by)) return null;
  const href = (by: string) => {
    const q = new URLSearchParams(Object.entries({ ...params, page: undefined, by }).filter((e): e is [string, string] => !!e[1]));
    return q.size ? `${path}?${q}` : path;
  };
  const pills = [{ v: "", label: allLabel, count: total ?? owners.total, on: !owners.by },
    ...owners.list.map((o) => ({ v: o.you ? "me" : o.id, label: o.you ? `${o.name} (you)` : o.name, count: o.count, on: owners.by === o.id }))];
  return (
    <nav aria-label={label} className={cx("flex flex-wrap items-center gap-1.5 text-sm", className)}>
      <span className="mr-1 text-xs font-medium uppercase tracking-wide text-slate-500">{label}</span>
      {pills.map((p) => (
        <Link key={p.v || "all"} href={href(p.v)} scroll={false} aria-current={p.on ? "true" : undefined}
          className={cx("rounded-full border px-3 py-1 font-medium transition-colors", p.on ? "border-transparent bg-btn text-btn-fg shadow-sm" : "border-line bg-surface text-slate-600 hover:border-slate-300 hover:text-slate-900")}>
          {p.label} <span className={cx("tabular-nums", p.on ? "text-white/80" : "text-slate-500")}>{p.count}</span>
        </Link>
      ))}
    </nav>
  );
}

/** Keeps the picked user when the page's search form is sent. */
export const OwnerInput = ({ owners }: { owners: Owners | null }) => (owners?.param ? <input type="hidden" name="by" value={owners.param} /> : null);

/** The last line of a card. */
export function AddedBy({ owners, id, label = "Added by", end, className }: { owners: Owners | null; id: string | null; label?: string; end?: ReactNode; className?: string }) {
  if (!owners) return null;
  const name = owners.nameOf(id);
  return (
    <p className={cx("flex items-center gap-2 border-t border-line pt-3 text-xs text-slate-600", className)}>
      <Initials name={name} /><span className="min-w-0 truncate">{label} <span className="font-semibold text-slate-800">{name}</span></span>
      {end && <span className="ml-auto shrink-0 text-slate-500">{end}</span>}
    </p>
  );
}

/** The user's name in a table, under an "Added by" heading that only admins get. */
export function OwnerCell({ owners, id, className }: { owners: Owners | null; id: string | null; className?: string }) {
  if (!owners) return null;
  const name = owners.nameOf(id);
  return <Td className={className}><span className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-slate-700"><Initials name={name} />{name}</span></Td>;
}

/** Cards in one block per user while an admin looks at everyone; one plain block otherwise. */
export function OwnerGroups<T>({ owners, rows, idOf, noun, children }: { owners: Owners | null; rows: T[]; idOf: (row: T) => string | null; noun: [string, string]; children: (rows: T[]) => ReactNode }) {
  const groups = owners && !owners.by
    ? owners.list.map((o) => ({ ...o, rows: rows.filter((r) => (idOf(r) ?? "none") === o.id) })).filter((g) => g.rows.length)
    : [];
  if (!groups.length || (groups.length === 1 && groups[0].you)) return <>{children(rows)}</>;
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.id} aria-label={`Added by ${g.name}`} className="space-y-3">
          <h2 className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
            <Initials name={g.name} size={28} />{g.name}{g.you && <span className="font-normal text-slate-500">(you)</span>}
            <span className="font-normal text-slate-500">· {g.rows.length} {g.rows.length === 1 ? noun[0] : noun[1]}</span>
          </h2>
          {children(g.rows)}
        </section>
      ))}
    </div>
  );
}

/** "Added by <name>" on one item's own page. Pass every user who had a part in it, e.g. who added it and who ran it. */
export async function OwnerNote({ viewer, by }: { viewer: Viewer; by: [label: string, id: string | null][] }) {
  if (!isAdmin(viewer)) return null;
  const names = await userNames(by.map(([, id]) => id));
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
      {by.map(([label, id]) => {
        const name = id ? names.get(id) ?? REMOVED_USER : REMOVED_USER;
        return <span key={label} className="inline-flex items-center gap-1.5"><Initials name={name} size={18} />{label} <span className="font-semibold text-slate-800">{name}{id === viewer.id && " (you)"}</span></span>;
      })}
    </span>
  );
}
