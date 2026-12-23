import { ParticleNotFound } from "@/components/premium";
import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

export const metadata = { title: "Page not found", robots: { index: false, follow: false } };

// A second pill beside the scene's own "Back to PitchGix" button, in the same shape (--nf-* come from the scene)
const pill = "inline-flex h-[34px] items-center rounded-full border border-[var(--pgx-card-border)] px-[15px] text-[13px] leading-none text-[color:var(--nf-ink)] no-underline transition-colors hover:bg-[var(--nf-button)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--nf-ink)]";

// The public site's header and footer around the particle 404 scene, as on the free tools pages.
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-surface text-slate-800">
      <SiteHeader />
      <main className="mx-auto w-full max-w-[1200px] flex-1">
        <ParticleNotFound
          className="h-[clamp(460px,72vh,720px)]"
          title="Page not found"
          message="This page doesn’t exist, or it has moved."
          homeHref="/"
          homeLabel="Back to PitchGix"
          secondary={<a href="/free-tools" className={pill}>Free tools</a>}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
