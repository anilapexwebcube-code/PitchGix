import { ParticleNotFound } from "@/components/premium";

export const metadata = { title: "Page not found" };

// Inside the app the sidebar and top bar stay, so this is only the scene: no website header or footer.
export default function NotFound() {
  return (
    <ParticleNotFound
      className="h-[clamp(420px,68vh,680px)] overflow-hidden rounded-2xl border bg-surface border-[var(--pgx-card-border)]"
      title="Page not found"
      message="It was deleted, or you don’t have access to it."
      homeHref="/"
      homeLabel="Back to the dashboard"
    />
  );
}
