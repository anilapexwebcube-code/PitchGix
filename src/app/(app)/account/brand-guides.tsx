"use client";
// The two guides of the Report branding tab: where each setting appears, and how to set everything up.
import type { ReactNode } from "react";
import { Dialog } from "@/components/gmb/reviews/shared";
import { Icon, type IconName } from "@/components/icons";
import { Button, Card } from "@/components/ui";
import { OFFER_MAX } from "@/lib/report-brand/rules";
import { RecordTable } from "./brand-domain";

type Place = { icon: IconName; label: string; text: string; limit: string; for?: "links" | "campaigns" };
const PLACES: Place[] = [
  { icon: "user", label: "Agency name", text: "After \"Prepared by\" at the top and end of a report, in the client's browser tab, in the PDF and Word title, and as the one who does a fix in the action plan of an audit.", limit: "One line, up to 60 characters. Empty: your workspace's company name." },
  { icon: "globe", label: "Website", text: "Your logo and name become links to it, so a report that is passed on leads back to you. The address also stands beside your logo.", limit: "A normal web address. Links work in the shared report, the PDF and the Word file." },
  { icon: "image", label: "Logo", text: "At the top left of the shared report, the PDF and the Word file, and on the password page. Without one, your agency name stands there.", limit: "PNG, SVG, JPG or WebP, up to 2 MB, from your computer or a web address. We keep a copy, so it also shows when the original is gone." },
  { icon: "palette", label: "Colour", text: "The audit cover, headings, buttons and charts, and the headings in Word. In charts it marks your client; competitors stay neutral.", limit: "Good, fair and poor results keep their green, yellow and red. Very light colours are darkened for text." },
  { icon: "eyeOff", label: "Hide the PitchGix name", text: "A report without an agency name no longer falls back to the workspace name, and the PitchGix icon leaves the client's browser tab.", limit: "The reports still run on PitchGix. The address of a link changes only with a report domain." },
  { icon: "dollar", label: "Your offer", text: "The last part of the reports you pick, on the shared page, in the PDF and in Word: service, price, what is included, a button and a contact line.", limit: `Needs a service name. Up to ${OFFER_MAX.lines} included lines. The button needs a booking link.` },
  { icon: "link", label: "Report domain", text: "The web address your client links open at: audits, deep audits, map rank scans, site audits and ranking reports.", limit: "One domain per person. Post approvals, review requests and profile invites stay on the PitchGix address.", for: "links" },
  { icon: "shield", label: "Password on new links", text: "Every new client link gets a random password. The password, the last day and the off switch of each link are on the card where the link is shown.", limit: "Only links made after you turn it on. Not on reports the audit widget emails by itself, because the visitor would have no password.", for: "links" },
  { icon: "templates", label: "Campaign link reports", text: "Your name, logo and colour on the PDF and Word file downloaded from a Link Building campaign.", limit: "Applies at each download. A report has to be published before its owner can download it.", for: "campaigns" },
  { icon: "mailboxes", label: "Emails from your address", text: "Report links, post approvals and Google profile invites go out from your mailbox with your From name.", limit: "Needs a connected mailbox. The audit widget, review requests and campaigns keep the mailbox and name set there." },
];

export function PlacesCard({ links, campaigns, guide }: { links: boolean; campaigns: boolean; guide: () => void }) {
  return (
    <Card title="Where each setting appears" description="What your client sees change, and what to keep in mind."
      actions={<Button type="button" size="sm" variant="secondary" onClick={guide}><Icon name="templates" size={14} />Read the setup guide</Button>}>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {PLACES.filter((p) => (p.for === "links" ? links : p.for === "campaigns" ? campaigns : true)).map((p) => (
          <li key={p.label} className="flex items-start gap-3 rounded-xl border border-[var(--pgx-card-border)] p-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon name={p.icon} size={17} /></span>
            <span className="min-w-0"><span className="block text-sm font-medium text-slate-900">{p.label}</span><span className="mt-0.5 block text-xs leading-5 text-slate-700">{p.text}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{p.limit}</span></span>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-600">
        <Icon name="refresh" size={14} className="mt-0.5 shrink-0" />
        <span>A report takes your branding when it is opened or downloaded, so a change also shows on every report you made before. Files a client has saved stay as they are. CSV files are plain data and carry no branding. The audit widget keeps its own name, logo and colour.</span>
      </p>
    </Card>
  );
}

const Step = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => (
  <section className="flex gap-4 border-b border-line py-5 first:pt-0 last:border-0 last:pb-0">
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-btn text-sm font-semibold text-btn-fg">{n}</span>
    <div className="min-w-0 flex-1"><h3 className="pt-1 text-[0.9375rem] font-semibold text-slate-900">{title}</h3><div className="mt-2 space-y-3 text-sm leading-6 text-slate-700">{children}</div></div>
  </section>
);
const Code = ({ children }: { children: ReactNode }) => <code className="select-all break-all rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.8125rem] text-slate-900">{children}</code>;
const list = "list-disc space-y-1.5 pl-5";

/** Everything about the tab, in the order one sets it up. */
export function SetupGuide({ host, target, links, campaigns, onClose }: { host: string; target: string | null; links: boolean; campaigns: boolean; onClose: () => void }) {
  let n = 0;
  const first = host.split(".")[0];
  return (
    <Dialog title="Set up your report branding" description="About five minutes. A report domain takes a little longer, because its record has to spread." onClose={onClose} wide>
      <Step n={++n} title="Add your name, website, logo and colour">
        <ul className={list}>
          <li>Type your agency name as clients know it, and your website. <Code>agency.com</Code> is enough.</li>
          <li>Upload a PNG or SVG logo with a transparent background, up to 2 MB, or paste the address of one. It is saved at once and sits on a white plate, so a white logo needs a darker version. In an SVG, turn text into shapes first.</li>
          <li>Pick your brand colour or type its code, such as <Code>#0a7d5a</Code>. The preview shows the result before you save.</li>
          <li>Turn on &quot;Hide the PitchGix name&quot; if nothing may name the platform. Then press <b>Save branding</b>.</li>
        </ul>
      </Step>
      <Step n={++n} title="Write your offer (optional)">
        <p>Fill in what you sell, the price, what is included and a booking link, then pick the reports that end with it. For clients who already pay you, leave the ranking reports and map scans out. Press <b>Save offer</b>.</p>
      </Step>
      {links && <Step n={++n} title="Use your own report domain (optional)">
        <p>Type your domain and press <b>Add domain</b>. Then add one record where you manage the DNS of your domain:</p>
        <RecordTable host={host} target={target} />
        <ul className={list}>
          <li><b>Cloudflare:</b> set the proxy to DNS only, the grey cloud. With the orange cloud on, Cloudflare answers for the name itself and the certificate cannot be made.</li>
          <li>Some providers want the whole name in the Name field. If <Code>{first}</Code> is refused, use <Code>{host}</Code>.</li>
          <li>Remove any other record with the name <Code>{first}</Code>. A name with a CNAME can have no second record.</li>
        </ul>
        <p>Come back and press <b>Check DNS</b>. New records usually show within a few minutes, sometimes up to an hour. Check as often as you like: it tells you exactly what the lookup found. To look yourself, run <Code>nslookup {host}</Code> and look for {target ? <Code>{target}</Code> : "the address of PitchGix"}.</p>
        <p>Once the record is right, the HTTPS certificate is made for you, usually within minutes, and we look again by ourselves. There is nothing to install or renew. Until then your links stay on the PitchGix address, so no client lands on a broken page. If the card says that a step is left for an admin, show it to them.</p>
      </Step>}
      <Step n={++n} title="Choose where the branding applies">
        <ul className={list}>
          {links && <li><b>Password on new client links:</b> the password is shown once, on the card of the link. Send it in another message than the link. A client types it once per browser and then has 7 days. After 8 wrong tries they wait 15 minutes.</li>}
          {campaigns && <li><b>Campaign link reports:</b> turn it on to have your branding on the PDF and Word files of your Link Building campaigns.</li>}
          <li><b>Emails from your own address:</b> connect the mailbox under Mailboxes first, then pick it and a From name. Use an address at your own domain and check its SPF, DKIM and DMARC records with the domain check on the Mailboxes page, so the emails do not land in spam.</li>
        </ul>
      </Step>
      {links && <Step n={++n} title="Share a report">
        <p>Open a finished audit, scan or site audit, or the settings of a website in Rank alerts, and create the client link. It uses your domain, the business name and a long random ending, such as <Code>https://{host}/joes-plumbing/a3f9…</Code>. Copy it, or press <b>Email the link</b>. There you also set a password or a last day.</p>
        <p>Anyone with the link can open the report without an account, unless it has a password. Search engines do not list it. Turning a link off ends it for good; a new one has a different address.</p>
      </Step>}
      <Step n={++n} title="If something is not working">
        <ul className={list}>
          {links && <>
            <li><b>Check DNS keeps failing.</b> The red text names what the lookup returned. A different address means the record points somewhere else. Nothing found usually means it has not spread yet.</li>
            <li><b>The browser warns about the certificate.</b> It is not ready, or the Cloudflare proxy is still on. Switch the proxy to DNS only, wait an hour and check again.</li>
            <li><b>The link opens no report.</b> It was turned off, or part of the address is missing. Create the link again and copy it whole.</li>
            <li><b>The domain worked, then stopped.</b> We look at live domains once a day and switch one off when its record no longer points here. New links then use the PitchGix address. Put the record back and check again.</li>
            <li><b>The client lost the password.</b> Press &quot;New password&quot; on the card of the link. The old one stops working at once.</li>
          </>}
          <li><b>The report still looks the same.</b> Press Save, then load the report again. A saved PDF or Word file does not change; download it again.</li>
          <li><b>A client&apos;s report shows another name.</b> Branding follows the owner of the report, not the person who opens it.</li>
        </ul>
      </Step>
    </Dialog>
  );
}
