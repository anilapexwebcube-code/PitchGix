// The first thing a new user sees: what Rank alerts does, with a sample alert, and the button that connects Search Console.
import { Icon, InlineIcon, type IconName } from "@/components/icons";
import { GlowLink } from "@/components/premium";
import { Badge, Card, LinkButton, Notice } from "@/components/ui";

const SAMPLE: { keyword: string; text: string; up: boolean; from: string; to: string }[] = [
  { keyword: "plumber in pune", text: "Entered the top 3", up: true, from: "5.2", to: "2.8" },
  { keyword: "bathroom fitting cost", text: "Dropped out of the top 10", up: false, from: "8.4", to: "13.1" },
  { keyword: "water tank cleaning", text: "Moved up 6 places", up: true, from: "17", to: "11" },
];
const STEPS: [IconName, string, string][] = [["link", "Connect Search Console", "Free, and read-only: PitchGix can look, not change."], ["search", "Pick website and keywords", "Tick them from the searches Google already shows you for."], ["bell", "Hear about real changes", "By email, Slack or here. One message a day at most."]];

export function Connect({ ready, admin, connected }: { ready: boolean; admin: boolean; /** Search Console is already connected: go straight to the website */ connected?: boolean }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card className="flex flex-col">
        <h2 className="text-xl font-bold leading-snug tracking-[-0.01em] text-slate-900">Know when a ranking moves, without checking</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">PitchGix reads your Google positions every day, straight from Search Console, and tells you when one really changed.</p>
        <ol className="mt-5 space-y-4">{STEPS.map(([icon, title, about], i) => (
          <li key={title} className="flex gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700"><Icon name={!i && connected ? "check" : icon} size={18} /></span><span><span className="block text-sm font-semibold text-slate-900">{i + 1}. {!i && connected ? "Search Console is connected" : title}</span><span className="block text-sm text-slate-600">{about}</span></span></li>
        ))}</ol>
        <div className="mt-6">{connected ? <GlowLink href="/gmb/rank-alerts/new" className="h-11 w-full text-sm sm:w-auto">Pick a website and keywords</GlowLink>
          : ready ? <GlowLink external href="/api/oauth/google/rank" className="h-11 w-full text-sm sm:w-auto">Connect Search Console</GlowLink>
          : admin ? <Notice tone="amber">PitchGix&apos;s Google sign-in is not set up yet. Save it in Settings first, then come back here. <LinkButton href="/settings" size="sm" variant="secondary" className="mt-3">Open Settings</LinkButton></Notice>
          : <Notice tone="amber">An admin has to set up PitchGix&apos;s Google sign-in in Settings first.</Notice>}</div>
      </Card>
      <Card className="bg-surface-2">
        <div className="mb-3 flex items-center justify-between gap-3"><p className="text-sm font-semibold text-slate-900">What an alert looks like</p><Badge>Example</Badge></div>
        <ul className="space-y-3">{SAMPLE.map((s) => (
          <li key={s.keyword} className="flex items-center gap-3 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-3.5">
            <span className={`grid size-9 shrink-0 place-items-center rounded-lg border ${s.up ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700"}`}><Icon name={s.up ? "sortUp" : "sortDown"} size={16} /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-900">{s.keyword}</span><span className="block text-sm text-slate-600">{s.text}</span></span>
            <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-sm font-semibold tabular-nums text-slate-900"><span className="text-slate-600">{s.from}</span><InlineIcon name="arrowRight" className="text-slate-500" />{s.to}</span>
          </li>
        ))}</ul>
        <p className="mt-4 text-sm leading-6 text-slate-600">It also tells you when Google shows the wrong page, when two of your pages compete for one keyword, and when a keyword vanishes or appears.</p>
      </Card>
    </div>
  );
}
