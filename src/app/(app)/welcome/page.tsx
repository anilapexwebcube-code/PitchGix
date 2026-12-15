import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { homeFor } from "@/lib/tools";
import { Card, LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";

export const metadata = { title: "Getting started" };

async function Body() {
  const u = await requireUser();
  if (u.tools.length > 0) redirect(homeFor(u.tools));
  return (
    <Card>
      <div className="py-6">
        <p className="font-semibold text-slate-900">Your account has no tools yet</p>
        <p className="mt-1 max-w-prose text-sm text-slate-600">
          {u.teamName
            ? `Your team, ${u.teamName}, has no tools turned on. Ask an admin to turn on the tools you need under Team.`
            : "You are not in a team yet. Ask an admin to add you to a team under Team; you will see its tools the next time you load a page."}
        </p>
        <div className="mt-5"><LinkButton href="/account" variant="secondary">Account security</LinkButton></div>
      </div>
    </Card>
  );
}

export default function WelcomePage() {
  return (
    <>
      <PageHeader title="Welcome to PitchGix" />
      <Suspense fallback={<PanelSkeleton rows={3} />}><Body /></Suspense>
    </>
  );
}
