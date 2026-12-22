import { Analytics } from "@/components/analytics";
import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

// Public pages (free tools, privacy, terms) share the home page's header, footer and width.
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-surface text-slate-800">
      <SiteHeader />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-6 py-12">{children}</main>
      <SiteFooter />
      <Analytics />
    </div>
  );
}
