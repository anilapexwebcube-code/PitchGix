// The details of an event or an offer, the same in the app and on the client's approval page.
import { cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { happeningTime } from "@/lib/gmb/posts/rules";
import type { Happening } from "@/lib/gmb/posts/types";

/** The title, days, code and terms of an event or an offer. */
export function HappeningInfo({ h, className }: { h: Happening; className?: string }) {
  return (
    <div className={cx("text-sm", className)}>
      <p className="flex items-start gap-1.5 font-semibold text-slate-900 [overflow-wrap:anywhere]"><Icon name={h.kind === "event" ? "calendar" : "tag"} size={15} className="mt-0.5 text-brand-700" />{h.title || (h.kind === "event" ? "Event" : "Offer")}</p>
      {happeningTime(h) && <p className="mt-0.5 text-xs font-medium text-slate-600">{happeningTime(h)}</p>}
      {h.coupon && <p className="mt-2 inline-block rounded-md border border-dashed border-brand-500 bg-brand-50 px-2 py-0.5 font-mono text-xs font-semibold text-brand-700">{h.coupon}</p>}
      {(h.terms || h.link) && <p className="mt-1.5 text-xs leading-5 text-slate-500 [overflow-wrap:anywhere]">{h.terms}{h.terms && h.link && <br />}{h.link && `Use it at ${h.link}`}</p>}
    </div>
  );
}
