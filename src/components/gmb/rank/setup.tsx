"use client";
// Turning on rank alerts, on one page: the website, the keywords, and when and where to be told. The card at the
// side says in one sentence what will happen.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { mapKeywordsAction, suggestAction, turnOn } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon, InlineIcon } from "@/components/icons";
import { GlowButton } from "@/components/premium";
import { useRun } from "@/components/gmb/reviews/shared";
import { Card, Field, Input, Select, cx } from "@/components/ui";
import { COUNTRIES, DEVICES, MOST_KEYWORDS, inCountry, siteName } from "@/lib/gmb/rank/rules";
import type { Business, Property } from "@/lib/gmb/rank/store";
import { BellOff, ToggleRow, words } from "./parts";
import { KeywordPicker, type Found } from "./picker";
import { TagInput } from "./tags";

const QUICK = [3, 5, 10, 20];

function Step({ n, done, title, about, children }: { n: number; done: boolean; title: string; about: string; children: ReactNode }) {
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className={cx("grid size-8 shrink-0 place-items-center rounded-full border text-sm font-bold tabular-nums transition-colors", done ? "border-emerald-600 bg-emerald-600 text-white dark:text-slate-50" : "border-brand-500 bg-brand-50 text-brand-700")}>{done ? <Icon name="check" size={16} strokeWidth={3} /> : n}</span>
        <div className="min-w-0"><h2 className="text-base font-semibold leading-tight text-slate-900">{title}{done && <span className="sr-only"> (done)</span>}</h2><p className="mt-0.5 text-sm text-slate-600">{about}</p></div>
      </div>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

const hostOf = (u: string) => { try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } };
/** The business whose website this is. */
const matching = (site: string, list: Business[]) => { const h = siteName(site).split("/")[0].toLowerCase(); return list.find((b) => { const w = b.website && hostOf(b.website); return !!w && (w === h || w.endsWith(`.${h}`)); })?.id ?? ""; };

export function Setup({ properties, accounts, country: start, mailbox, bellOff, businesses, known }: {
  properties: Property[]; accounts: { id: string; email: string; error: string }[]; country: string; /** the address emails go to; "" = no mailbox to send from */ mailbox: string; /** rank alerts are off in the user's profile */ bellOff: boolean;
  businesses: Business[]; /** tags already in use */ known: string[];
}) {
  const router = useRouter(), { busy, run } = useRun();
  const [site, setSite] = useState(properties.length === 1 ? properties[0].site : ""), [country, setCountry] = useState(start), [device, setDevice] = useState("");
  const [picked, setPicked] = useState<string[]>([]), [threshold, setThreshold] = useState(5);
  const [email, setEmail] = useState(!!mailbox), [inApp, setInApp] = useState(true), [weekly, setWeekly] = useState(true);
  const [name, setName] = useState(""), [tags, setTags] = useState<string[]>([]), [client, setClient] = useState(() => matching(site, businesses)), [maps, setMaps] = useState<{ of: string; list: string[] }>({ of: "", list: [] });
  useEffect(() => {
    if (!client) return;
    let here = true;
    mapKeywordsAction(client).then((r) => { if (here && r.ok) setMaps({ of: client, list: r.list }); }, () => {});
    return () => { here = false; };
  }, [client]);
  const [found, setFound] = useState<Found>({ state: site ? "loading" : "idle" }), [again, setAgain] = useState(0);
  const link = properties.find((p) => p.site === site)?.link ?? "", asked = useRef(0);
  useEffect(() => {
    if (!site) return;
    const n = ++asked.current;
    suggestAction(link, site, country, device).then(
      (r) => { if (n === asked.current) setFound(r.ok ? { state: "ready", list: r.list } : { state: "error", error: r.error }); },
      () => { if (n === asked.current) setFound({ state: "error", error: "We couldn't reach the server. Check your connection and try again." }); });
  }, [site, link, country, device, again]);
  const read = () => setFound({ state: "loading" });
  const missing = !site ? "Pick a website" : !picked.length ? "Pick at least one keyword" : !email && !inApp ? "Pick where the alerts go" : "";
  const go = async () => {
    const r = await run("on", () => turnOn({ link, site, country, device, keywords: picked, threshold, email, inApp, name, tags, clientId: client, weekly }));
    if (r) router.push(`/gmb/rank-alerts/${r.id}?on=1`);
  };
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-5">
        <Step n={1} done={!!site} title="Website" about="Every website in your Search Console account is here.">
          <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <Field label="Website"><Select value={site} onChange={(e) => { setSite(e.target.value); setClient(matching(e.target.value, businesses)); setPicked([]); read(); }}>
              <option value="" disabled>Pick a website</option>{properties.map((p) => <option key={p.site} value={p.site}>{siteName(p.site)}{p.site.startsWith("sc-domain:") ? " (whole domain)" : ""}</option>)}</Select></Field>
            <Field label="Customers search from"><Select value={country} onChange={(e) => { setCountry(e.target.value); if (site) read(); }}>{COUNTRIES.map(([c, name]) => <option key={c} value={c}>{name}</option>)}</Select></Field>
            <Field label="On"><Select value={device} onChange={(e) => { setDevice(e.target.value); if (site) read(); }}>{DEVICES.map(([d, name]) => <option key={d} value={d}>{name}</option>)}</Select></Field>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Field label="Business (optional)" hint={businesses.length ? "Puts its map scans next to the website" : "Add businesses under GMB to link one"}><Select value={client} onChange={(e) => setClient(e.target.value)}><option value="">Not linked</option>{businesses.map((b) => <option key={b.id} value={b.id}>{b.name}{b.city && `, ${b.city}`}</option>)}</Select></Field>
            <Field label="Name (optional)" hint="To follow the same website twice"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={site ? siteName(site) : ""} /></Field>
            <div><p className="mb-1 text-sm font-medium text-slate-700">Tags (optional)</p><TagInput value={tags} onChange={setTags} known={known} label="Tags" placeholder="A team member, a city" /></div>
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600"><InlineIcon name="link" /> Read with {accounts.map((a) => a.email).join(", ")}. Read-only: PitchGix cannot change anything there. <a href="/api/oauth/google/rank" className="font-semibold text-brand-700 hover:underline">Use another Google account</a></p>
        </Step>
        <Step n={2} done={picked.length > 0} title="Keywords" about="Tick the searches that bring you customers, or type your own.">
          <KeywordPicker found={site ? found : { state: "idle" }} picked={picked} onChange={setPicked} most={MOST_KEYWORDS} maps={maps.of === client ? maps.list : []} onRetry={() => { read(); setAgain((n) => n + 1); }} />
        </Step>
        <Step n={3} done={email || inApp} title="Alerts" about="You can change all of this later, and switch single alerts on or off.">
          <fieldset><legend className="mb-2 text-sm font-medium text-slate-800">Tell me when a keyword moves by</legend>
            <div className="flex flex-wrap items-center gap-3"><div className="pgx-seg">{QUICK.map((n) => <button key={n} type="button" aria-pressed={n === threshold} onClick={() => setThreshold(n)}>{n} places</button>)}</div><span className="text-sm text-slate-600">or more, up or down</span></div>
          </fieldset>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <ToggleRow icon="mailboxes" on={email} onChange={setEmail} disabled={!mailbox} title="Email" about={mailbox ? <>One email a day at most, to <span className="break-all font-medium text-slate-800">{mailbox}</span></> : <>PitchGix sends from your own mailbox. <Link href="/mailboxes" className="font-semibold text-brand-700 hover:underline">Connect one</Link> to use this.</>} />
            <ToggleRow icon="bell" on={inApp} onChange={setInApp} title="In PitchGix" about={bellOff ? <BellOff own /> : "Under the bell at the top, on every page"} />
            <div className="md:col-span-2"><ToggleRow icon="calendar" on={weekly} onChange={setWeekly} title="Weekly summary" about="Every Monday: the average position and the biggest gains and drops, also when nothing moved" /></div>
          </div>
          <p className="mt-3 text-xs text-slate-600">Slack channels are under Rank alerts, Email and Slack. A channel for all websites gets this one too.</p>
        </Step>
      </div>
      <aside className="xl:sticky xl:top-20">
        <Card>
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><span className="grid size-8 place-items-center rounded-lg border border-brand-200 bg-brand-50 text-brand-700"><Icon name="bell" size={16} /></span>What you will get</p>
          <p className="mt-3 text-sm leading-6 text-slate-700">{site ? <>PitchGix follows <b className="text-slate-900">{words(picked.length, "keyword")}</b> of <b className="break-words text-slate-900">{siteName(site)}</b> {country ? <>in <b className="text-slate-900">{inCountry(country)}</b></> : "in every country"}, and tells you when one moves <b className="text-slate-900">{threshold} places</b> or more, or crosses the top 3, 10 or 20.</> : "Pick a website to begin. It takes about a minute."}</p>
          <ul className="mt-4 space-y-2.5 border-t border-line pt-4 text-sm leading-5 text-slate-700">
            {["Only changes that held for two days, so one odd day stays quiet.", "One message a day at most for each website.", "Google publishes two to three days late, so alerts come that much later."].map((x) => <li key={x} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-emerald-600" />{x}</li>)}
          </ul>
          <GlowButton type="button" onClick={go} disabled={!!missing || !!busy} className="mt-5 h-11 w-full text-sm">{busy ? "Turning on…" : "Turn on rank alerts"}</GlowButton>
          <p className="mt-2 min-h-5 text-center text-xs text-slate-600" role="status">{missing}</p>
        </Card>
      </aside>
    </div>
  );
}
