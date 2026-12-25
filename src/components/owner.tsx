// "Whose data?" for admins: the picker above a list, and, while everyone's data shows, the name on a card or in a
// table and groups of cards per user. Members never see any of it (their `owners` is null).
import type { ReactNode } from "react";
import { REMOVED_USER, userNames, type Owners } from "@/lib/owners";
import { OwnerPicker } from "./owner-picker";
import { PersonCard } from "./person-card";
import { isAdmin, type Viewer } from "@/lib/scope";
import { Td, cx } from "./ui";

/** A user's initials in a circle. */
export function Initials({ name, size = 20 }: { name: string; size?: number }) {
  const text = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
  return <span aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.42 }} className="grid shrink-0 place-items-center rounded-full bg-brand-100 font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">{text}</span>;
}

/** A user's name with their details on hover. For admins only, like every name here. `within`: it sits inside a link. */
export function UserName({ id, name, within, className }: { id: string | null | undefined; name: string; within?: boolean; className?: string }) {
  if (!id || name === REMOVED_USER) return <span className={className}>{name}</span>;
  return <PersonCard kind="user" id={id} name={name} within={within} className={className} />;
}

/** "Viewing: My data", for admins: one button, however many users there are. `params` are the page's other settings (search, tab, sort), kept when the user changes. */
export function OwnerFilter({ owners, path, params = {}, label = "Viewing", allLabel = "All users", className }: {
  owners: Owners | null; path: string; params?: Record<string, string | undefined>; label?: string; allLabel?: string; className?: string;
}) {
  if (!owners) return null;
  return (
    <OwnerPicker className={className} label={label} allLabel={allLabel} path={path} start={owners.start} me={owners.me}
      params={Object.fromEntries(Object.entries(params).filter((e): e is [string, string] => !!e[1] && e[0] !== "page" && e[0] !== "by"))}
      now={owners.all ? { v: "all", name: allLabel } : owners.by === owners.me ? { v: "me", name: "My data" } : { v: owners.by, name: owners.name }} />
  );
}

/** Keeps the picked user when the page's search form is sent. */
export const OwnerInput = ({ owners }: { owners: Owners | null }) => (owners?.param ? <input type="hidden" name="by" value={owners.param} /> : null);

/** The last line of a card. `within`: the whole card is a link. */
export function AddedBy({ owners, id, label = "Added by", end, className, within }: { owners: Owners | null; id: string | null; label?: string; end?: ReactNode; className?: string; within?: boolean }) {
  if (!owners?.all && !end) return null;
  if (!owners?.all) return <p className={cx("border-t border-line pt-3 text-xs text-slate-500", className)}>{end}</p>;
  const name = owners.nameOf(id);
  return (
    <p className={cx("flex items-center gap-2 border-t border-line pt-3 text-xs text-slate-600", className)}>
      <Initials name={name} /><span className="min-w-0 truncate">{label} <UserName id={id} name={name} within={within} className="font-semibold text-slate-800" /></span>
      {end && <span className="ml-auto shrink-0 text-slate-500">{end}</span>}
    </p>
  );
}

/** The user's name in a table, under an "Added by" heading: only while everyone's data shows (`owners?.all`). */
export function OwnerCell({ owners, id, className }: { owners: Owners | null; id: string | null; className?: string }) {
  if (!owners?.all) return null;
  const name = owners.nameOf(id);
  return <Td className={className}><span className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-slate-700"><Initials name={name} /><UserName id={id} name={name} /></span></Td>;
}

/** "Added by <name>" on one item's own page. Pass every user who had a part in it, e.g. who added it and who ran it. */
export async function OwnerNote({ viewer, by }: { viewer: Viewer; by: [label: string, id: string | null][] }) {
  if (!isAdmin(viewer)) return null;
  const names = await userNames(by.map(([, id]) => id));
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
      {by.map(([label, id]) => {
        const name = id ? names.get(id) ?? REMOVED_USER : REMOVED_USER;
        return <span key={label} className="inline-flex items-center gap-1.5"><Initials name={name} size={18} />{label} <span className="font-semibold text-slate-800"><UserName id={id} name={name} />{id === viewer.id && " (you)"}</span></span>;
      })}
    </span>
  );
}
