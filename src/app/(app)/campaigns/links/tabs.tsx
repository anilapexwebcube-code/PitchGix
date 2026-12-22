import Link from "next/link";
import { cx } from "@/components/ui";

const TABS = [["/campaigns/links", "Links"], ["/campaigns/links/images", "Images"]] as const;

/** Switches between the links and the images of My Links. */
export function LinkTabs({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <nav aria-label="My Links" className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={on === href ? "page" : undefined}
          className={cx("-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium", on === href ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}>{label}</Link>
      ))}
    </nav>
  );
}
