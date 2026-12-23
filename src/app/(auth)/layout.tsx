import Link from "next/link";
import { Icon } from "@/components/icons";
import { LogoMark, Wordmark } from "@/components/logo";
import { AuroraBackdrop, GlowCard } from "@/components/premium";
import { LookStyle } from "@/components/look/look-style";
import { getLook } from "@/lib/look/store";

export async function generateMetadata() {
  const { appName } = await getLook();
  return { title: { default: appName, template: `%s · ${appName}` } };
}

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { appName, logo } = await getLook();
  return (
    <div className="relative isolate grid min-h-screen place-items-center overflow-hidden bg-gradient-to-br from-slate-50 to-brand-50 px-4 py-12">
      <LookStyle show="default" />
      <AuroraBackdrop />
      <div className="w-full max-w-sm">
        {/* plain links to /home: a full page load, because the landing page has its own security headers */}
        <a href="/home" aria-label={`${appName} home page`} className="mx-auto mb-6 flex w-fit items-center justify-center gap-2">
          <LogoMark logo={logo} className="size-9" />
          <span className="text-lg"><Wordmark name={appName} /></span>
        </a>
        <GlowCard className="p-6">{children}</GlowCard>
        <p className="mt-5 text-center">
          <a href="/home" className="inline-flex items-center gap-2 text-sm font-medium text-brand-600 hover:text-brand-700"><Icon name="home" size={15} />Back to home page</a>
        </p>
        <p className="mt-4 flex justify-center gap-4 text-xs text-slate-500">
          <Link href="/privacy" className="hover:text-slate-800">Privacy</Link>
          <Link href="/terms" className="hover:text-slate-800">Terms</Link>
        </p>
      </div>
    </div>
  );
}
