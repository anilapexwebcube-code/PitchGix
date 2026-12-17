import { LinkButton, buttonClass } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="grid min-h-[70vh] place-items-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-8 text-center shadow-[var(--pgx-card-shadow)]">
        <h1 className="text-lg font-semibold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">This page does not exist, or it was removed.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <LinkButton href="/">Open PitchGix</LinkButton>
          <a href="/home" className={buttonClass("secondary")}>Home page</a>
        </div>
      </div>
    </div>
  );
}
