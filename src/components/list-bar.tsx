// The row above a list: search by name, whose data an admin looks at, and a note when only the newest rows show.
// Lists read a fixed number of rows at most, so they open as fast for a user with 100,000 rows as for one with 10.
import Form from "next/form";
import type { Owners } from "@/lib/owners";
import { OwnerFilter, OwnerInput } from "./owner";
import { Input, buttonClass, cx } from "./ui";

/** Rows a list shows at most; the rest is found with the search. */
export const LIST_MAX = 300;
/** The same for lists of cards. */
export const CARDS_MAX = 60;

export function ListBar({ owners, path, params = {}, q = "", shown, max = LIST_MAX, placeholder = "Search by name…", label, name = "q", always, className }: {
  owners: Owners | null; path: string; params?: Record<string, string | undefined>; q?: string;
  /** rows found, before cutting to `max` */
  shown: number; max?: number; placeholder?: string; label?: string; className?: string;
  /** the search word's name in the address */
  name?: string;
  /** show the search however short the list is */
  always?: boolean;
}) {
  const search = always || !!q || shown >= 8;
  if (!owners && !search) return null;
  return (
    <div className={cx("space-y-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <OwnerFilter owners={owners} path={path} params={{ ...params, [name]: q }} label={label} />
        {search && (
          <Form action={path} role="search" className="flex min-w-0 items-center gap-2 sm:ml-auto">
            <OwnerInput owners={owners} />
            {Object.entries(params).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
            <Input name={name} type="search" key={q} defaultValue={q} maxLength={100} placeholder={placeholder} aria-label={placeholder.replace("…", "")} className="w-56 min-w-0" />
            <button className={buttonClass("secondary")}>Search</button>
          </Form>
        )}
      </div>
      {shown > max && <p className="text-xs text-slate-500">The newest {max} are shown. Use the search to find an older one.</p>}
    </div>
  );
}

/** "Nothing here" for the list the bar stands above. */
export const emptyFor = (owners: Owners | null, q: string, noun: string) =>
  q ? { title: "Nothing matches", description: "Try another word." }
    : owners?.other ? { title: `No ${noun} here`, description: owners.all ? `No user has added ${noun} yet.` : `${owners.name} has not added ${noun} yet.` } : null;

/** A search word as an ILIKE pattern. */
export const likeOf = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;
/** ?q= of an address. */
export const readQ = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");
