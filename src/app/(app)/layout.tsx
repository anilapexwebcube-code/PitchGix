import { Suspense } from "react";
import Link from "next/link";
import { Sidebar, SidebarNav } from "@/components/sidebar";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { LogoMark, Wordmark } from "@/components/logo";
import { logout } from "../(auth)/actions";

async function Brand() {
  await requireUser({ allowNo2fa: true });
  const s = await getSettings();
  return <Wordmark name={s.appName} dark />;
}

async function UserMenu() {
  const u = await requireUser({ allowNo2fa: true });
  return (
    <div className="flex items-center gap-3">
      <Link href="/account" title="Account security" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 -m-1 hover:bg-white/5">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-semibold text-white">
          {u.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-white">{u.name}</span>
          <span className="block truncate text-xs text-slate-400">{u.role === "admin" ? "Admin" : "Member"}{u.totpEnabled ? " · 2FA on" : ""}</span>
        </span>
      </Link>
      <form action={logout}>
        <button className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-white/10 hover:text-white" title="Sign out">Sign out</button>
      </form>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-[#0b0b0f] py-5">
        <div className="mb-6 flex items-center gap-2 px-6 text-base font-semibold text-white">
          <LogoMark className="size-8" />
          <Suspense fallback={<Wordmark name="PitchGix" dark />}><Brand /></Suspense>
        </div>
        <Suspense fallback={<SidebarNav path={null} />}><Sidebar /></Suspense>
        <div className="border-t border-white/10 px-4 pt-4">
          <Suspense fallback={<div className="h-8" />}><UserMenu /></Suspense>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-8 py-7">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
