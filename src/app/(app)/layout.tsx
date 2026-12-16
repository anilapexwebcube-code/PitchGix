import { Suspense } from "react";
import Link from "next/link";
import { Sidebar, SidebarNav } from "@/components/sidebar";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { needsReplyCount } from "@/lib/inbox-queries";
import { engineHealthy, engineState } from "@/lib/engine/tick";
import { LogoMark, Wordmark } from "@/components/logo";
import { Icon } from "@/components/icons";
import { RefreshButton, SearchBox, SideToggle, ThemeToggle } from "@/components/shell";
import { buttonClass, cx } from "@/components/ui";
import { AccountMenu, NotificationBell } from "@/components/top-menus";

async function Brand() {
  await requireUser({ allowNo2fa: true });
  const s = await getSettings();
  return <Wordmark name={s.appName} dark />;
}

async function Nav() {
  const u = await requireUser({ allowNo2fa: true });
  const outreach = u.tools.includes("outreach");
  return <Sidebar inbox={outreach ? await needsReplyCount() : 0} access={{ tools: u.tools, admin: u.role === "admin" }} />;
}

/** Contact search: outreach users only. */
async function HeaderSearch() {
  const u = await requireUser({ allowNo2fa: true });
  return u.tools.includes("outreach") ? <SearchBox /> : null;
}

/** "New campaign": outreach users only. */
async function NewCampaign() {
  const u = await requireUser({ allowNo2fa: true });
  if (!u.tools.includes("outreach")) return null;
  return (
    <Link href="/campaigns/new" className={cx(buttonClass("primary"), "h-10 rounded-xl px-4")}>
      <Icon name="plus" size={15} strokeWidth={2.4} /><span className="hidden sm:inline">New campaign</span>
    </Link>
  );
}

/** Top right: the notification bell and the account menu. */
async function TopMenus() {
  const u = await requireUser({ allowNo2fa: true });
  return (
    <>
      <NotificationBell />
      <AccountMenu name={u.name} email={u.email} role={u.role} teamName={u.teamName} twoStep={u.totpEnabled} />
    </>
  );
}

/** Green while the sending engine has run in the last 10 minutes. */
async function EngineStatus() {
  const u = await requireUser({ allowNo2fa: true });
  if (!u.tools.includes("outreach")) return null;
  const s = await engineState();
  const ok = engineHealthy(s);
  const last = s.lastTickAt ? new Date(s.lastTickAt).toLocaleString("en-GB", { timeZone: (await getSettings()).timezone || "UTC" }) : "never";
  return (
    <Link href="/settings" title={`Sending engine · last run: ${last}`}
      className={cx("hidden h-10 items-center gap-2 rounded-xl px-2 text-xs font-medium md:inline-flex", ok ? "text-slate-600" : "text-amber-700")}>
      <span className={cx("size-2 rounded-full", ok ? "pgx-glow bg-emerald-500 shadow-[0_0_10px_#10b981]" : "bg-amber-500")} />
      {ok ? "Engine live" : "Engine not running"}
    </Link>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="pgx-side sticky top-0 flex h-screen shrink-0 flex-col gap-1 overflow-y-auto overflow-x-hidden border-r border-[#161a22] bg-[#0b0b0f] py-5">
        <Link href="/" className="pgx-side-item mb-5 flex items-center gap-2.5 px-5 text-[17px] font-bold text-white">
          <LogoMark className="size-8 drop-shadow-[0_6px_12px_rgb(0_108_217/.55)]" />
          <span className="pgx-side-label"><Suspense fallback={<Wordmark name="PitchGix" dark />}><Brand /></Suspense></span>
        </Link>
        <Suspense fallback={<SidebarNav path={null} />}><Nav /></Suspense>
        <div className="mt-4 flex flex-col gap-2 px-3">
          <SideToggle />
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-canvas/80 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1440px] items-center gap-2.5 px-8 py-3">
            <Suspense fallback={null}><HeaderSearch /></Suspense>
            <div className="flex-1" />
            <Suspense fallback={null}><EngineStatus /></Suspense>
            <ThemeToggle />
            <RefreshButton />
            <Suspense fallback={null}><NewCampaign /></Suspense>
            <Suspense fallback={<div className="size-10" />}><TopMenus /></Suspense>
          </div>
        </header>
        <main className="mx-auto max-w-[1440px] px-8 pb-16 pt-7">
          {children}
        </main>
      </div>
    </div>
  );
}
