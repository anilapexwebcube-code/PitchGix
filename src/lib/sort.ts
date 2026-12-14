// One-click column sorting, kept in the URL (?sort=key&dir=asc) so it also works across pages.
import { sql, type SQL, type AnyColumn } from "drizzle-orm";

export type Dir = "asc" | "desc";
type Params = Record<string, string | string[] | undefined>;
export type SortState = { key: string | null; dir: Dir; path: string; params: Record<string, string> };

/** Reads ?sort and ?dir, accepting only the given keys. `def` is used when the URL has none (null = the page's own order). */
export function readSort(path: string, sp: Params, keys: readonly string[], def: string | null, defDir: Dir = "desc"): SortState {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v && k !== "page" && k !== "sort" && k !== "dir") params[k] = v;
  const key = typeof sp.sort === "string" && keys.includes(sp.sort) ? sp.sort : def;
  const dir: Dir = typeof sp.sort === "string" && keys.includes(sp.sort) ? (sp.dir === "asc" ? "asc" : "desc") : defDir;
  return { key, dir, path, params };
}

/** Link for a heading click: first click uses `first`, clicking the active column flips it. Goes back to page 1. */
export function sortHref(s: SortState, key: string, first: Dir): string {
  const dir: Dir = s.key === key ? (s.dir === "asc" ? "desc" : "asc") : first;
  return `${s.path}?${new URLSearchParams({ ...s.params, sort: key, dir })}`;
}

/** Keeps the current sort in pagination links. */
export const sortParams = (s: SortState): Record<string, string> => (s.key ? { sort: s.key, dir: s.dir } : {});

/** SQL ORDER BY piece; empty values always go last. */
export const orderSql = (col: AnyColumn | SQL, dir: Dir): SQL => sql`${col} ${sql.raw(dir === "asc" ? "ASC" : "DESC")} NULLS LAST`;

/** Sorts rows already loaded in full; empty values always go last. */
export function sortRows<T>(rows: T[], get: (r: T) => string | number | Date | null | undefined, dir: Dir): T[] {
  const m = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    const ex = x === null || x === undefined || x === "", ey = y === null || y === undefined || y === "";
    if (ex || ey) return ex === ey ? 0 : ex ? 1 : -1;
    if (typeof x === "string" && typeof y === "string") return m * x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" });
    return m * (Number(x) - Number(y));
  });
}
