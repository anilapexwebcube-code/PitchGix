import Link from "next/link";
import { COUNT_CAP } from "@/lib/count";
import { buttonClass } from "./ui";

/** Previous and Next under a list. `n` may be a count that stopped at the cap (COUNT_CAP + 1). */
export function PageLinks({ page, per, n, shown, href }: { page: number; per: number; n: number; /** rows on this page */ shown: number; href: (page: number) => string }) {
  const capped = n > COUNT_CAP, next = capped ? shown === per : page * per < n;
  if (page === 1 && !next) return null;
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
      <span className="text-slate-500">Page {page.toLocaleString("en-US")}{!capped && ` of ${Math.max(1, Math.ceil(n / per)).toLocaleString("en-US")}`}</span>
      <div className="flex gap-2">
        {page > 1 && <Link className={buttonClass("secondary", "sm")} href={href(page - 1)}>Previous</Link>}
        {next && <Link className={buttonClass("secondary", "sm")} href={href(page + 1)}>Next</Link>}
      </div>
    </div>
  );
}
