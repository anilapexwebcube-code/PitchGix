// What a client sees instead of the report: a password to type, or that the link has ended. In the sender's branding,
// and with nothing of the report itself.
import type { ReactNode } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { BrandBar, BrandStyle } from "@/components/report-brand";
import { Icon, type IconName } from "@/components/icons";
import type { ReportBy } from "@/lib/report-brand/rules";
import { isReportHost } from "@/lib/share-links/domain";
import { linkState } from "@/lib/share-links/visit";
import { UnlockForm } from "./unlock-form";

const Panel = ({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) => (
  <div className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-6 sm:p-8">
    <span className="grid size-11 place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700"><Icon name={icon} size={20} /></span>
    <h1 className="mt-4 text-xl font-semibold text-slate-900">{title}</h1>
    <p className="mt-1.5 text-sm leading-6 text-slate-600">{text}</p>
    {children}
  </div>
);

/** null when this visitor may see the report. Ask before loading what the report is made of. */
export async function linkWall(token: string, by: ReportBy): Promise<ReactNode> {
  const state = await linkState(token);
  if (state === "open") return null;
  const who = by.name || "the person who sent it";
  return (
    <div className="mx-auto max-w-md py-8 sm:py-16">
      <BrandStyle by={by} />
      <BrandBar by={by} />
      {state === "locked"
        ? <Panel icon="shield" title="This report has a password" text={`Type the password you got from ${who}.`}><UnlockForm token={token} /></Panel>
        : <Panel icon="clock" title="This link has ended" text={`Ask ${who} for a new one.`} />}
    </div>
  );
}

/** For a link that opens no report: the usual page, or on a report domain one that does not name the platform. */
export async function noReport(): Promise<ReactNode> {
  if (!(await isReportHost((await headers()).get("host")))) notFound();
  return <div className="mx-auto max-w-md py-8 sm:py-16"><Panel icon="link" title="This link does not open a report" text="It was turned off, or the address is not complete. Ask the person who sent it for a new one." /></div>;
}
