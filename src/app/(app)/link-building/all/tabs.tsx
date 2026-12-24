import { Suspense } from "react";
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { REQUESTS, pendingRequests } from "@/lib/link-building/requests";

const TABS = [["/link-building/all", "Campaigns"], [REQUESTS, "Requests"]] as const;

async function Waiting() {
  if ((await requireTool("link_building")).role !== "admin") return null;
  const n = await pendingRequests();
  return n > 0 && <span className="pgx-seg-n" title="Waiting for your answer">{n}</span>;
}
/** Switches between the campaigns and what their users ask for, on the Admin Dashboard. */
export function AdminTabs({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <nav aria-label="Link campaigns" className="pgx-seg mb-5">
      {TABS.map(([href, label]) => <Link key={href} href={href} aria-current={on === href ? "page" : undefined}>{label}{href === REQUESTS && <Suspense> <Waiting /></Suspense>}</Link>)}
    </nav>
  );
}
