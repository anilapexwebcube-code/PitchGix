import { Suspense } from "react";
import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { getLook, themeOf } from "@/lib/look/store";
import { LookStyle, lookVersion } from "@/components/look/look-style";
import { LookSync } from "@/components/look/look-sync";
import { needsReplyCount } from "@/lib/inbox-queries";
import { engineHealthy, engineState } from "@/lib/engine/tick";
import { LogoMark, Wordmark } from "@/components/logo";
import { Icon, SIDE_ICON } from "@/components/icons";
import { MenuButton, MenuClose, RefreshButton, SearchBox, SideTheme, SideTip, SideToggle, ThemeToggle } from "@/components/shell";
import { buttonClass, cx } from "@/components/ui";
import { AccountMenu, NotificationBell } from "@/components/top-menus";

// the browser tab shows the platform's own name too
export async function generateMetadata() {
  const { appName } = await getLook();
  return { title: { default: appName, template: `%s · ${appName}` } };
}

/** This person's theme, on this device. */
async function MyTheme() {
  const u = await requireUser({ allowNo2fa: true });
  const [{ choose }, theme, version] = await Promise.all([getLook(), themeOf(u.id), lookVersion()]);
  return <LookSync theme={choose ? theme : null} version={version} />;
}

async function Nav() {
  const u = await requireUser({ allowNo2fa: true });
  const outreach = u.tools.includes("outreach");
  const { labels, choose } = await getLook();
  return <Sidebar inbox={outreach ? await needsReplyCount(u) : 0} access={{ tools: u.tools, admin: u.role === "admin", themes: choose }} labels={labels} />;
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
      <Icon name="plus" size={15} strokeWidth={2.4} /><span className="max-sm:sr-only md:max-lg:sr-only">New campaign</span>
    </Link>
  );
}

/** Top right: the notification bell and the account menu. */
async function TopMenus() {
  const u = await requireUser({ allowNo2fa: true });
  return (
    <>
      <NotificationBell />
      <AccountMenu name={u.name} email={u.email} role={u.role} teamName={u.teamName} twoStep={u.totpEnabled} themes={u.role === "admin" || (await getLook()).choose} />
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
      {/* only the dot on a tablet: the words would push the top bar past the edge of the screen */}
      <span className="max-lg:sr-only">{ok ? "Engine live" : "Engine not running"}</span>
    </Link>
  );
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { appName, logo } = await getLook();
  return (
    <div className="flex min-h-screen">
      <LookStyle show="all" />
      <Suspense fallback={null}><MyTheme /></Suspense>
      <aside id="pgx-menu" tabIndex={-1} className="pgx-side sticky top-0 flex h-dvh shrink-0 flex-col border-r border-[var(--pgx-side-line)] bg-[var(--pgx-side-bg)] py-5 outline-none">
        <Link href="/" aria-label="Dashboard" data-tip="Dashboard" className="pgx-side-item mb-1 flex items-center gap-2.5 px-5 text-[1.0625rem] font-bold text-[var(--pgx-side-fg)]">
          <LogoMark logo={logo} className="size-8" />
          <span className="pgx-side-label"><Wordmark name={appName} dark /></span>
        </Link>
        <MenuClose />
        <div className="pgx-side-scroll flex min-h-0 flex-1 flex-col">
          <Suspense fallback={null}><Nav /></Suspense>
        </div>
        <div className="flex flex-col gap-0.5 px-3 pt-2">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full page load: the public website has its own look, not the workspace's theme */}
          <a href="/help" aria-label="Help and guides" data-tip="Help and guides" className="pgx-side-item relative flex h-10 items-center gap-3 rounded-[var(--pgx-r-ctl)] px-3 text-sm text-[var(--pgx-side-muted)] transition-colors hover:bg-[var(--pgx-side-hover)] hover:text-[var(--pgx-side-fg)]">
            <Icon name="help" size={SIDE_ICON} />
            <span className="pgx-side-label flex-1 truncate">Help and guides</span>
          </a>
          {/* a full page load: the landing page has its own security headers (its map needs them) */}
          <a href="/home" aria-label="Home page" data-tip="Home page" className="pgx-side-item relative flex h-10 items-center gap-3 rounded-[var(--pgx-r-ctl)] px-3 text-sm text-[var(--pgx-side-muted)] transition-colors hover:bg-[var(--pgx-side-hover)] hover:text-[var(--pgx-side-fg)]">
            <Icon name="home" size={SIDE_ICON} />
            <span className="pgx-side-label flex-1 truncate">Home page</span>
          </a>
          <SideTheme />
          <SideToggle />
        </div>
      </aside>
      <div className="pgx-scrim" />
      <SideTip />
      <div id="pgx-page" className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-canvas/80 backdrop-blur-md">
          <div className="flex items-center gap-2.5 px-4 py-3 sm:px-8">
            <MenuButton />
            <Suspense fallback={null}><HeaderSearch /></Suspense>
            <div className="flex-1 max-sm:hidden" />
            <div className="ml-auto flex items-center gap-2.5">
              <Suspense fallback={null}><EngineStatus /></Suspense>
              <ThemeToggle />
              <RefreshButton />
              <Suspense fallback={null}><NewCampaign /></Suspense>
              <Suspense fallback={<div className="size-10" />}><TopMenus /></Suspense>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1440px] overflow-x-clip px-4 sm:px-8 pb-16 pt-7">
          {children}
        </main>
      </div>
    </div>
  );
}
