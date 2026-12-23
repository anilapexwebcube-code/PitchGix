import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { Icon } from "@/components/icons";

/** Newer / older links under a list that comes in pages. */
export function Pager({ path, params, page, pages }: { path: string; params: Record<string, string | undefined>; page: number; pages: number }) {
  if (pages <= 1) return null;
  const to = (n: number) => ({ pathname: path, query: { ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)), ...(n > 1 ? { page: String(n) } : {}) } });
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-500">
      {page > 1 ? <Link href={to(page - 1)} className={buttonClass("secondary", "sm")}><Icon name="arrowLeft" size={14} />Newer</Link> : <span />}
      <span className="tabular-nums">Page {Math.min(page, pages)} of {pages}</span>
      {page < pages ? <Link href={to(page + 1)} className={buttonClass("secondary", "sm")}>Older<Icon name="arrowRight" size={14} /></Link> : <span />}
    </nav>
  );
}
