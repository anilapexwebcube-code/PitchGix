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
import { logout } from "../(auth)/actions";
import { ConfirmForm } from "@/components/forms";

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

async function UserMenu() {
  const u = await requireUser({ allowNo2fa: true });
  const initials = u.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/[.06] bg-white/[.04] p-2">
      <Link href="/account" title="Account security" className="pgx-side-item flex min-w-0 flex-1 items-center gap-2.5 rounded-lg hover:bg-white/5">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#006cd9] text-xs font-semibold text-white">{initials}</span>
        <span className="pgx-side-label min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-white">{u.name}</span>
          <span className="block truncate text-[11px] text-[#8391a7]">{u.role === "admin" ? "Admin" : u.teamName ? `${u.teamName} team` : "No team yet"}{u.totpEnabled ? " · 2FA on" : ""}</span>
        </span>
        <span className="pgx-tip">{u.name}</span>
      </Link>
      <ConfirmForm action={logout} confirm={{ title: "Sign out of PitchGix?", message: "You will need to sign in again on this browser.", confirmLabel: "Sign out", tone: "danger" }}>
        <button className="grid size-8 place-items-center rounded-lg text-[#94a3b8] transition-colors hover:bg-white/10 hover:text-white" aria-label="Sign out" title="Sign out">
          <Icon name="logout" size={16} />
        </button>
      </ConfirmForm>
    </div>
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
          <Suspense fallback={<div className="h-12" />}><UserMenu /></Suspense>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-canvas/80 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center gap-2.5 px-8 py-3">
            <Suspense fallback={null}><HeaderSearch /></Suspense>
            <div className="flex-1" />
            <Suspense fallback={null}><EngineStatus /></Suspense>
            <ThemeToggle />
            <RefreshButton />
            <Suspense fallback={null}><NewCampaign /></Suspense>
          </div>
        </header>
        <main className="px-8 pb-10 pt-7">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
