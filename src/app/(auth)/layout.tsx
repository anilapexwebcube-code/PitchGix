import Link from "next/link";
import { LogoMark, Wordmark } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-br from-slate-50 to-brand-50 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <LogoMark className="size-9" />
          <span className="text-lg"><Wordmark name="PitchGix" /></span>
        </div>
        <div className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-6 shadow-[var(--pgx-card-shadow)]">{children}</div>
        <p className="mt-4 flex justify-center gap-4 text-xs text-slate-500">
          <Link href="/home" className="hover:text-slate-800">About</Link>
          <Link href="/privacy" className="hover:text-slate-800">Privacy</Link>
          <Link href="/terms" className="hover:text-slate-800">Terms</Link>
        </p>
      </div>
    </div>
  );
}
