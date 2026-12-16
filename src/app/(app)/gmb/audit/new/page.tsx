import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { Card, PageHeader, PanelSkeleton } from "@/components/ui";
import { ClientForm } from "../forms";
import { googleKey } from "@/lib/gmb/places";

export const metadata = { title: "Add a client" };

async function Body() {
  await requireTool("gmb_audit");
  return <Card><ClientForm hasKey={Boolean(await googleKey())} /></Card>;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Add a client" back={{ href: "/gmb/audit", label: "Business Profile audit" }}
        description="The business details. Next you read its profile and run the first audit." />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body /></Suspense>
    </>
  );
}
