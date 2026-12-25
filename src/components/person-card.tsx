"use client";
// A contact's or a user's name that shows their details in a card on hover. The details are read when the card opens.
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { ContactCard, UserCard } from "@/lib/people";
import { HoverCard, HoverHead, HoverLines } from "./hover-card";
import { Icon, type IconName } from "./icons";
import { Badge, StatusBadge } from "./ui";

type Kind = "contact" | "user";
type Got = { card: ContactCard | UserCard } | { error: string };

const FRESH = 30_000;
/** Moving over the same name again asks the server only once in a while. */
const seen = new Map<string, { at: number; got: Promise<Got> }>();
function load(key: string): Promise<Got> {
  const old = seen.get(key);
  if (old && Date.now() - old.at < FRESH) return old.got;
  const got = fetch(`/api/people/${key}`).then(async (r): Promise<Got> => {
    // signed out: the answer is the sign-in page
    if (r.redirected) return { error: "Your session has ended. Sign in again." };
    const data = await r.json();
    return r.ok ? { card: data } : { error: data.message };
  }).catch((): Got => ({ error: "The details could not be loaded. Check your connection." }));
  if (seen.size > 300) seen.clear();
  seen.set(key, { at: Date.now(), got });
  void got.then((x) => { if ("error" in x) seen.delete(key); });
  return got;
}

const link = "text-brand-700 underline-offset-2 hover:underline";
const n = (x: number | null, one: string, many = `${one}s`) => `${(x ?? 0).toLocaleString("en")} ${x === 1 ? one : many}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const some = (list: string[]) => list.slice(0, 2).join(", ") + (list.length > 2 ? ` and ${list.length - 2} more` : "");
const site = (s: string) => { try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return u.hostname.includes(".") ? u : null; } catch { return null; } };
const mail = (email: string) => <a href={`mailto:${email}`} className={link}>{email}</a>;

function Actions({ items }: { items: [icon: IconName, label: string, href: string][] }) {
  return (
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line pt-3 text-[0.8125rem] font-medium">
      {items.map(([icon, label, href]) => <Link key={href} href={href} className={`inline-flex items-center gap-1.5 ${link}`}><Icon name={icon} size={14} />{label}</Link>)}
    </p>
  );
}

function Contact({ id, c }: { id: string; c: ContactCard }) {
  const web = site(c.website || c.domain);
  return (
    <>
      <HoverHead icon="user" title={c.name || c.email} sub={c.company || (c.name ? undefined : "No name saved")} badge={<StatusBadge status={c.status} />} />
      {c.blocked && <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:border-amber-500/40"><Icon name="block" size={14} className="mt-px" />On the do-not-contact list, so never emailed.</p>}
      <HoverLines lines={[
        { icon: "mailboxes", label: "Email", value: mail(c.email) },
        { icon: "phone", label: "Phone", value: c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className={link}>{c.phone}</a> },
        { icon: "globe", label: "Website", value: web && <a href={web.href} target="_blank" rel="noopener noreferrer" className={link}>{web.hostname.replace(/^www\./, "")}</a> },
        { icon: "send", label: "Emails", value: c.sent ? `${n(c.sent, "email")} sent, last on ${day(c.lastSentAt!)}` : "No email sent yet" },
        { icon: "reply", label: "Replies", value: c.replies > 0 && `${n(c.replies, "reply", "replies")}, last on ${day(c.lastReplyAt!)}` },
        { icon: "target", label: "Campaigns", value: c.campaigns.length > 0 && `In ${c.campaigns.length === 1 ? "campaign" : "campaigns"}: ${some(c.campaigns)}` },
        { icon: "lists", label: "Lists", value: c.lists.length > 0 && `On ${c.lists.length === 1 ? "list" : "lists"}: ${some(c.lists)}` },
        { icon: "tag", label: "Tags", value: c.tags.length > 0 && `Tagged ${some(c.tags)}` },
        { icon: "templates", label: "Notes", value: c.notes && <span className="line-clamp-2">{c.notes}</span> },
        { icon: "clock", label: "Added", value: `Added ${c.addedBy ? `by ${c.addedBy} ` : ""}on ${day(c.addedAt)}` },
      ]} />
      <Actions items={[["user", "Open contact", `/contacts/${id}`], ...(c.sent || c.replies ? [["inbox", "Conversation", `/inbox/${id}`] as [IconName, string, string]] : [])]} />
    </>
  );
}

function User({ id, u }: { id: string; u: UserCard }) {
  return (
    <>
      <HoverHead icon="user" title={u.you ? `${u.name} (you)` : u.name} sub={u.role === "admin" ? "Admin, sees every tool" : u.team ? `Member, ${u.team} team` : "Member, in no team"} badge={!u.active && <Badge tone="amber">Disabled</Badge>} />
      <HoverLines lines={[
        { icon: "mailboxes", label: "Email", value: mail(u.email) },
        ...(u.businesses == null ? [] : [
          { icon: "store" as const, label: "GMB work", value: `${n(u.businesses, "business", "businesses")}, ${n(u.checks, "audit or scan", "audits and scans")}` },
          { icon: "contacts" as const, label: "Outreach", value: `${n(u.contacts, "contact")}, ${n(u.campaigns, "campaign")}` },
          { icon: "bell" as const, label: "Waiting", value: !!u.waiting && `${n(u.waiting, "thing")} waiting for them` },
        ]),
        { icon: "clock", label: "Last active", value: u.lastActiveAt ? `Last active on ${day(u.lastActiveAt)}` : "Not active yet" },
        { icon: "calendar", label: "Joined", value: `Joined on ${day(u.joinedAt)}` },
      ]} />
      <Actions items={[["user", "Open user page", `/users/${id}`]]} />
    </>
  );
}

function Details({ kind, id }: { kind: Kind; id: string }) {
  const [got, setGot] = useState<Got | null>(null);
  useEffect(() => {
    let on = true;
    void load(`${kind}/${id}`).then((x) => { if (on) setGot(x); });
    return () => { on = false; };
  }, [kind, id]);
  if (!got) {
    return (
      <div role="status" className="animate-pulse motion-reduce:animate-none">
        <span className="sr-only">Loading details</span>
        <div className="flex items-center gap-3"><span className="size-9 rounded-lg bg-slate-200" /><span className="grid flex-1 gap-1.5"><span className="h-3.5 w-3/5 rounded bg-slate-200" /><span className="h-3 w-2/5 rounded bg-slate-200" /></span></div>
        <div className="mt-3 grid gap-2.5 border-t border-line pt-3">{["w-4/5", "w-1/2", "w-2/3"].map((w) => <span key={w} className={`h-3 rounded bg-slate-200 ${w}`} />)}</div>
      </div>
    );
  }
  if ("error" in got) return <p role="alert" className="text-[0.8125rem] text-slate-600">{got.error}</p>;
  return kind === "contact" ? <Contact id={id} c={got.card as ContactCard} /> : <User id={id} u={got.card as UserCard} />;
}

/**
 * `href`: the name is a link, as before, and the card opens on hover. `within`: the name sits inside a link or another
 * control, so it is plain text with a card. Without either, the name is a button that also opens the card with a tap or a key.
 */
export function PersonCard({ kind, id, name, href, within, className, children }: {
  kind: Kind; id: string; name: string; href?: string; within?: boolean; className?: string; children?: ReactNode;
}) {
  return <HoverCard label={`About ${name}`} trigger={children ?? name} href={href} within={within} className={className}><Details kind={kind} id={id} /></HoverCard>;
}
