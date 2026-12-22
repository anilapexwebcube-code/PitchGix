// The audit widget as other websites show it in a frame. Which websites may frame it is set per widget
// (the proxy sends frame-ancestors for this page). ?preview=1 shows it without sending anything.
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { widgetByKey } from "@/lib/gmb/widget/run";
import { AuditWidgetForm } from "@/components/gmb/audit-widget-form";

export const metadata: Metadata = { title: "Free Google Business Profile audit", robots: { index: false, follow: false } };

async function Body({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { key } = await params, sp = await searchParams;
  const w = await widgetByKey(key);
  if (!w) return <p className="p-6 text-sm text-slate-600">This audit form was not found.</p>;
  if (!w.active) return <p className="rounded-2xl border border-slate-300 bg-white p-6 text-sm text-slate-600">This audit form is paused right now. Please try again later.</p>;
  return (
    <AuditWidgetForm widgetKey={w.publicKey} preview={sp.preview === "1"} emails={w.mode === "instant" && !!w.mailboxId}
      look={{ brandName: w.brandName, brandColor: w.brandColor, logoUrl: w.logoUrl, heading: w.heading, intro: w.intro, buttonText: w.buttonText, thanksText: w.thanksText, askPhone: w.askPhone, mode: w.mode }} />
  );
}

export default function Page({ params, searchParams }: PageProps<"/embed/audit/[key]">) {
  return <main className="mx-auto max-w-[720px]"><Suspense><Body params={params} searchParams={searchParams} /></Suspense></main>;
}
