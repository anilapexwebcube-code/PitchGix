import Link from "next/link";

const TABS = [["/link-building/links", "Links"], ["/link-building/links/images", "Images"]] as const;

/** Switches between the links and the images of My Links. */
export function LinkTabs({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <nav aria-label="My Links" className="pgx-seg mb-5">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={on === href ? "page" : undefined}>{label}</Link>
      ))}
    </nav>
  );
}
