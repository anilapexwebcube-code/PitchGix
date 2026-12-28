// The sender's name, logo and colour on a report. Server-safe, no data loading but the workspace's look.
import { getLook } from "@/lib/look/store";
import { brandCss, fitLogo, siteLabel, type ReportBy } from "@/lib/report-brand/rules";
import { cx } from "./ui";

export { OfferBlock } from "./offer-block";

/** The sender's colour over the workspace's, on the pages a client opens and on the PDF. Not for pages of the app. */
export async function BrandStyle({ by }: { by: ReportBy }) {
  if (!by.accent) return null;
  const w = await getLook();
  return <style dangerouslySetInnerHTML={{ __html: brandCss(w.themes[w.fallback], by.accent) }} />;
}

const link = "underline-offset-2 hover:underline";

/** The logo, or the name when there is none. On a white plate, so a dark logo also shows on the cover and in dark mode. */
export function BrandMark({ by, className }: { by: ReportBy; className?: string }) {
  const size = by.logo && fitLogo(by.logo, 160, 40);
  const mark = by.logo && size
    // eslint-disable-next-line @next/next/no-img-element -- a small picture we drew ourselves, inside the page
    ? <span className="inline-flex rounded-lg bg-white p-1.5 ring-1 ring-slate-900/10"><img src={by.logo.src} alt={by.name || "Logo"} width={size.width} height={size.height} className="h-auto max-w-full" /></span>
    : <span className="break-words text-lg font-semibold">{by.name}</span>;
  return by.website
    ? <a href={by.website} target="_blank" rel="noopener noreferrer" className={cx("inline-block min-w-0", !by.logo && link, className)}>{mark}</a>
    : <span className={cx("inline-block min-w-0", className)}>{mark}</span>;
}

/** The line above a report: who it is from. Nothing when the sender set nothing. */
export function BrandBar({ by, className }: { by: ReportBy; className?: string }) {
  if (!by.own) return null;
  return (
    <div className={cx("mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-slate-900", className)}>
      {(by.logo || by.name) && <BrandMark by={by} />}
      {by.website && <a href={by.website} target="_blank" rel="noopener noreferrer" className={cx("text-sm opacity-75", link)}>{siteLabel(by.website)}</a>}
    </div>
  );
}

/** "Prepared by Acme." at the end of a report; nothing when there is no name to show. */
export const PreparedBy = ({ by }: { by: ReportBy }) => (by.name ? <>Prepared by <ByName by={by} />.</> : null);

/** The name in "Prepared by …", linked to the website when there is one. */
export const ByName = ({ by }: { by: ReportBy }) =>
  by.website ? <a href={by.website} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{by.name}</a> : <>{by.name}</>;
