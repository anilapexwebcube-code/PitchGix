import Link from "next/link";
import { LogoMark, Wordmark } from "@/components/logo";
import { ADDRESS } from "./company";


export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-slate-800">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/home" className="flex items-center gap-2">
            <LogoMark className="size-8" />
            <span className="text-lg"><Wordmark name="PitchGix" /></span>
          </Link>
          <Link href="/login" className="rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Sign in</Link>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-12">{children}</main>
      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-4xl flex-wrap gap-x-6 gap-y-2 px-6 py-6 text-sm text-slate-500">
          <span>© PitchGix · {ADDRESS}</span>
          <Link href="/home" className="hover:text-slate-800">Home</Link>
          <Link href="/privacy" className="hover:text-slate-800">Privacy Policy</Link>
          <Link href="/terms" className="hover:text-slate-800">Terms of Service</Link>
        </div>
      </footer>
    </div>
  );
}
