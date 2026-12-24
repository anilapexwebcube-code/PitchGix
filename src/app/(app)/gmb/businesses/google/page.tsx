// Business profiles: connect the Google accounts that manage Google Business Profiles, tick the profiles to add
// (each becomes a business in Businesses), and send clients a link to connect theirs.
import { Suspense } from "react";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireAnyTool } from "@/lib/auth";
import { isAdmin } from "@/lib/scope";
import { BUSINESS_TOOLS } from "@/lib/tools";
import { gbpStatus, inviteLink, listConnections } from "@/lib/gmb/gbp";
import { BrandGradient, GlowLink } from "@/components/premium";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GoogleG } from "@/components/gmb/google-g";
import { InviteCard, ProfilesWorkspace } from "./profiles";

export const metadata = { title: "Business accounts" };
type Search = Promise<Record<string, string | string[] | undefined>>;
const START = "/api/oauth/google/gbp";

function ConnectButton({ ready }: { ready: boolean }) {
  if (!ready) {
    return <span aria-disabled="true" className="inline-flex h-10 cursor-not-allowed items-center gap-2 rounded-xl border border-line bg-surface-2 px-4 text-sm font-semibold text-slate-400"><GoogleG size={16} className="opacity-50" /> Connect a Google account</span>;
  }
  return <GlowLink href={START} external className="inline-flex h-10 items-center gap-2 px-4 text-sm"><Icon name="plus" size={16} /> Connect a Google account</GlowLink>;
}

function NotReady({ google, admin }: { google: boolean; admin: boolean }) {
  return (
    <div role="status" className="mb-5 flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
      <span className="mt-0.5 shrink-0"><Icon name="clock" size={18} /></span>
      <div className="min-w-0 space-y-1">
        {!google ? (
          <>
            <p className="font-semibold">Google sign-in is not set up yet, so connecting is switched off.</p>
            <p>{admin ? <>Add the Google OAuth client in <Link href="/settings" className="font-semibold underline">Settings</Link>. The same client signs in Gmail mailboxes.</> : "Ask an admin to add the Google OAuth client in Settings."}</p>
          </>
        ) : (
          <>
            <p className="font-semibold">{admin ? "Waiting for Google to approve Business Profile access, so connecting is switched off." : "Connecting Google accounts is not switched on yet."}</p>
            <p>{admin
              ? <>Google lets an app read Business Profiles only after it approves the app&apos;s Google Cloud project. Send Google&apos;s Basic API Access form. Once the quota for the Business Profile APIs shows 300 a minute, set <code className="rounded bg-amber-100 px-1 font-mono text-xs dark:bg-amber-500/20">GBP_API_ENABLED=1</code> in Vercel and redeploy. The steps are in <code className="rounded bg-amber-100 px-1 font-mono text-xs dark:bg-amber-500/20">docs/google-business-profile.md</code>.</>
              : "An admin is setting this up."}</p>
          </>
        )}
      </div>
    </div>
  );
}

async function Body({ searchParams }: { searchParams: Search }) {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const s = await gbpStatus();
  const ready = s.google && s.api;
  const [connections, invite, boxes] = await Promise.all([
    listConnections(u),
    ready ? inviteLink(u.id) : Promise.resolve(null),
    db.select({ id: t.mailboxes.id, email: t.mailboxes.email, status: t.mailboxes.status }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, u.id)),
  ]);
  const notice = one("gbp") === "connected" ? { ok: true, text: `Connected ${one("account").slice(0, 120)}. Tick the profiles to add.` }
    : one("gbp") === "error" ? { ok: false, text: (one("reason") || "The Google account could not be connected.").slice(0, 300) } : null;
  const inviteProps = { url: invite?.url ?? "", expires: invite ? invite.expiresAt.toISOString() : "", mailboxes: boxes.filter((b) => b.status !== "error").map((b) => ({ id: b.id, email: b.email })), ready };

  return (
    <>
      {!ready && <NotReady google={s.google} admin={isAdmin(u)} />}
      {connections.length === 0 ? (
        <div className="space-y-5">
          {notice && <p role={notice.ok ? "status" : "alert"} className={`rounded-xl border px-4 py-3 text-sm ${notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{notice.text}</p>}
          <div className="grid gap-5 lg:grid-cols-5">
            <section className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8 lg:col-span-3">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-btn text-btn-fg shadow-[0_10px_24px_-12px_var(--pgx-btn-glow)]"><Icon name="store" size={22} /></span>
              <h2 className="mt-4 text-lg font-semibold text-slate-900">Connect your first Google account</h2>
              <p className="mt-1.5 max-w-xl text-sm text-slate-600">Sign in with the Google account that manages the profiles. You see every location it can manage here, and you tick the ones to add. Agencies can connect one account per client, or send the client a link.</p>
              <ul className="mt-5 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
                {["Only the profiles you tick are saved, each as a business.", "Nothing is ever changed on Google from here.", "Your Google sign-in is stored encrypted.", "Disconnect at any time, here or in your Google account."].map((x) => (
                  <li key={x} className="flex gap-2"><span className="mt-0.5 text-emerald-600"><Icon name="check" size={16} /></span>{x}</li>
                ))}
              </ul>
              <div className="mt-6"><ConnectButton ready={ready} /></div>
            </section>
            <InviteCard {...inviteProps} className="lg:col-span-2" stacked />
          </div>
        </div>
      ) : (
        <ProfilesWorkspace connections={connections.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() }))}
          selected={one("connection")} notice={notice} showOwner={isAdmin(u)} invite={inviteProps} ready={ready} />
      )}
    </>
  );
}

async function Actions() {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  const [s, list] = await Promise.all([gbpStatus(), listConnections(u)]);
  return list.length ? <ConnectButton ready={s.google && s.api} /> : null;
}

export default function BusinessProfilesPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <PageHeader eyebrow="GMB Tools" title={<><BrandGradient>Business</BrandGradient> accounts</>}
        back={{ href: "/gmb/businesses", label: "Businesses" }}
        description="Connect the Google accounts that manage your Google Business Profiles, then tick the profiles you want. Each ticked profile becomes a business in Businesses; nothing else from the Google account is saved."
        actions={<Suspense fallback={null}><Actions /></Suspense>} />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
