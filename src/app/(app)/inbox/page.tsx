import { Suspense } from "react";
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { OwnerFilter } from "@/components/owner";
import { PersonCard } from "@/components/person-card";
import { listDrafts } from "@/lib/webmail/drafts";
import { feedsOf } from "@/lib/webmail/box";
import { CATEGORY_TABS, TABS, listMail, listUpdates, mailCounts, type Tab } from "@/lib/webmail/list";
import { mailReady } from "@/lib/webmail/ready";
import { parseSearch } from "@/lib/webmail/search";
import { BASIC_FOLDERS, FOLDERS, type Folder } from "@/lib/webmail/shared";
import { myLabels } from "@/lib/webmail/threads";
import { PRIORITIES } from "@/lib/ai-labels";
import type { ReplyPriority } from "@/db/schema";
import { ComposeButton } from "@/components/compose";
import { Icon, type IconName } from "@/components/icons";
import { Badge, Card, EmptyState, PageHeader, PanelSkeleton, cx, fmtDate } from "@/components/ui";
import { AllMail } from "./all-mail";
import { DraftsList } from "./drafts-list";
import { MailList } from "./mail-list";
import { needsUpdate } from "./needs-update";
import { MailSearch } from "./mail-search";

export const metadata = { title: "Inbox" };
const PAGE = 50;
type SP = { in?: string; tab?: string; label?: string; q?: string; page?: string; pri?: string; sort?: string; by?: string };

const TAB_ICON: Record<Tab, IconName> = { primary: "inbox", promotions: "tag", social: "team", updates: "bell", needs: "reply", unread: "mailboxes", notices: "alert" };
const EMPTY: Partial<Record<Folder, [string, string]>> = {
  starred: ["No starred conversations", "Click the star next to a conversation to find it here quickly."],
  snoozed: ["Nothing is snoozed", "Snooze a conversation and it leaves the inbox until the time you pick."],
  important: ["Nothing is important right now", "Emails the AI ranks as urgent or high, and the ones you mark yourself, are listed here."],
  sent: ["No sent emails yet", "Emails you write with Compose and answers you send are listed here."],
  scheduled: ["Nothing is scheduled", "In Compose, open the arrow next to Send to pick a time."],
  drafts: ["No drafts", "An email you have not finished is saved here by itself. Drafts from your connected mailboxes are listed here too."],
  archived: ["Nothing is archived", "Archived conversations leave the inbox. A new reply brings them back."],
  spam: ["No spam here", "Spam of your connected mailboxes is listed here. Conversations you report as spam stay out of the inbox, also when they write again."],
  trash: ["Trash is empty", "Deleted conversations are kept here. A new reply brings one back to the inbox."],
};

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams, ready = await mailReady();
  const q = (sp.q || "").trim().slice(0, 300), search = q ? parseSearch(q) : null;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  // a user's inbox is the replies of their own contacts in their own mailboxes
  const owners = await ownersFor(user, sp.by), v = viewAs(user, owners), own = !owners?.other;
  const labels = own ? await myLabels(user.id) : [];
  const label = labels.find((l) => l.id === sp.label);
  const asked = (search?.in || sp.in || "") as Folder, known = asked in FOLDERS && (ready || BASIC_FOLDERS.includes(asked)) && (own || (asked !== "drafts" && asked !== "scheduled"));
  // a search looks everywhere but in Spam and Trash
  const folder: Folder = known ? asked : q ? "all" : "inbox";
  const tab: Tab = folder === "inbox" && !label && !q && sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "primary";
  const pri = sp.pri === "none" || PRIORITIES.includes(sp.pri as ReplyPriority) ? sp.pri! : "", byPriority = sp.sort === "priority";
  const by = owners?.param ? `&by=${owners.param}` : "";

  // the folder is in the menu, but its table is not in the database yet
  if (!ready && own && asked in FOLDERS && !BASIC_FOLDERS.includes(asked)) return needsUpdate(FOLDERS[asked], user.role === "admin");

  const asDraft = folder === "drafts" || folder === "scheduled";
  const [counts, feeds, mail, drafts, updates] = await Promise.all([
    mailCounts(v, own), own ? feedsOf(user.id) : [],
    asDraft || tab === "notices" ? null : listMail(v, {
      own, folder, tab, page, size: PAGE, labels, byPriority, search: search || pri ? { ...(search ?? parseSearch("")), ...(pri ? { priority: pri } : {}) } : null,
      // the labels inside a label belong to it too
      ...(label ? { labelIds: labels.filter((l) => l.id === label.id || l.name.toLowerCase().startsWith(`${label.name.toLowerCase()}/`)).map((l) => l.id) } : {}),
    }),
    asDraft ? listDrafts(user.id, folder === "scheduled", search?.words.join(" ") ?? "", page, PAGE) : null,
    tab === "notices" ? listUpdates(v, page, PAGE) : null,
  ]);
  const tabs: Tab[] = ["primary", ...(counts.box ? CATEGORY_TABS : []), "needs", "unread"];
  const title = label ? label.name : q ? `Results for ${q}` : tab === "notices" ? TABS.notices : folder === "inbox" ? "" : FOLDERS[folder];
  if (mail) await nameOwners(owners, mail.rows.map((r) => r.owner_id));
  const total = (mail ?? drafts ?? updates)!.total;
  const base: Record<string, string> = {
    ...(label ? { label: label.id } : q ? { q } : { in: folder }), ...(tab !== "primary" ? { tab } : {}), ...(pri ? { pri } : {}), ...(byPriority ? { sort: "priority" } : {}), ...(owners?.param ? { by: owners.param } : {}),
  };
  const href = (p: Record<string, string>) => "/inbox?" + new URLSearchParams(Object.fromEntries(Object.entries({ ...base, ...p }).filter(([, x]) => x !== "")));
  const older = page * PAGE < total ? href({ page: String(page + 1) }) : "", newer = page > 1 ? href({ page: String(page - 1) }) : "";
  const [none, why] = q ? ["No conversations found", "Try fewer words. from:, to:, subject:, label:, is:unread, is:starred, has:attachment, after: and before: work here too."]
    : label ? ["No conversations with this label", "Drag a conversation onto the label, or tick it and use the label button."]
      : EMPTY[folder] ?? [CATEGORY_TABS.includes(tab) ? `Nothing in ${TABS[tab]}` : tab === "needs" ? "You're all caught up" : tab === "unread" ? "Everything is read" : "Your inbox is empty", "Replies to your campaigns and to the emails you write appear here a few minutes after they arrive."];
  const pager = (older || newer) && (
    <div className="flex items-center justify-end gap-3 border-t border-[var(--pgx-line)] px-4 py-2.5 text-sm text-slate-600">
      Page {page} of {Math.ceil(total / PAGE)}
      {newer && <Link href={newer} className="font-medium text-brand-700 hover:underline">Newer</Link>}{older && <Link href={older} className="font-medium text-brand-700 hover:underline">Older</Link>}
    </div>
  );

  return (
    <>
      <div className="mb-3 flex items-center gap-2"><MailSearch q={q} by={by} ready={ready} /><span className="md:hidden"><ComposeButton /></span></div>
      <OwnerFilter owners={owners} path="/inbox" params={{ in: folder, ...(tab !== "primary" ? { tab } : {}) }} className="mb-3" />
      {own && ready && <AllMail feeds={feeds} />}
      <div className="min-w-0">
        <Card padded={false}>
          {!title ? (
            <nav aria-label="Inbox tabs" className="flex overflow-x-auto [scrollbar-width:none] border-b border-[var(--pgx-line)]">
              {tabs.map((k) => (
                <Link key={k} href={href({ tab: k === "primary" ? "" : k, page: "" })} aria-current={k === tab ? "page" : undefined}
                  className={cx("flex h-12 min-w-34 flex-[1_0_auto] items-center gap-2.5 whitespace-nowrap border-b-[3px] px-4 text-sm font-medium outline-none focus-visible:bg-slate-100", k === tab ? "border-brand-600 text-brand-700" : "border-transparent text-slate-600 hover:bg-slate-100")}>
                  <Icon name={TAB_ICON[k]} size={17} />{TABS[k]}
                  {counts[k] > 0 && <span className="pgx-label rounded-full px-2 py-px text-xs font-semibold tabular-nums">{counts[k].toLocaleString("en-IN")}</span>}
                </Link>
              ))}
            </nav>
          ) : <h2 className="border-b border-[var(--pgx-line)] px-5 py-3 text-sm font-semibold text-slate-900">{title}</h2>}
          {mail && <MailList rows={mail.rows} folder={label ? "" : folder} labels={labels} ready={ready} own={own} owners={owners?.all ? Object.fromEntries(mail.rows.filter((r) => r.owner_id).map((r) => [r.owner_id!, owners.nameOf(r.owner_id)])) : null} from={(page - 1) * PAGE + 1} total={total} older={older} newer={newer}
            priority={{ on: pri, links: Object.fromEntries(["", ...PRIORITIES, "none"].map((p) => [p, href({ pri: p, page: "" })])) }} sort={{ on: byPriority, newest: href({ sort: "", page: "" }), first: href({ sort: "priority", page: "" }) }} />}
          {drafts && <DraftsList scheduled={folder === "scheduled"} rows={drafts.rows.map((r) => ({ ...r, at: r.at.toISOString(), sendAt: r.sendAt?.toISOString() ?? null }))} />}
          {updates && (
            <ul className="divide-y divide-[var(--pgx-line)]">
              {updates.rows.map((u) => {
                const inner = <>
                  <span className="flex min-w-0 items-center gap-2 md:w-72 md:shrink-0"><Badge tone={u.kind === "bounce" ? "red" : u.kind === "unsubscribe" ? "amber" : "gray"}>{u.kind === "bounce" ? "Bounced" : u.kind === "unsubscribe" ? "Asked to stop" : "Auto-reply"}</Badge><span className="truncate text-slate-800">{u.contactId ? <PersonCard kind="contact" id={u.contactId} name={u.from} within /> : u.from}</span></span>
                  <span className="min-w-0 flex-1 truncate"><span className="text-slate-800">{u.subject || "(no subject)"}</span>{u.snippet && <span className="text-slate-500"> - {u.snippet}</span>}</span>
                  <span className="shrink-0 text-xs tabular-nums text-slate-500">{fmtDate(u.at)}</span>
                </>;
                const look = "flex flex-col gap-x-3 gap-y-1 px-5 py-2.5 text-sm md:flex-row md:items-center";
                return <li key={u.id}>{u.contactId ? <Link href={`/inbox/${u.contactId}`} className={cx(look, "hover:bg-slate-50")}>{inner}</Link> : <div className={look}>{inner}</div>}</li>;
              })}
            </ul>
          )}
          {total === 0 && (tab === "notices" ? <EmptyState title="Nothing here" description="Out-of-office notes, stop requests and emails that did not arrive are listed here." /> : <EmptyState title={none} description={why} />)}
          {(drafts || updates) && pager}
        </Card>
        {tab === "notices" && <p className="mt-3 text-xs text-slate-500">The number next to Bounces counts the last 7 days. See everything by kind in the <Link href="/replies" className="underline">mail log</Link>.</p>}
        {folder === "important" && !label && <p className="mt-3 text-xs text-slate-500">The AI reads an email when someone opens the conversation.</p>}
        {!ready && user.role === "admin" && <p className="mt-3 text-xs text-slate-500">Stars, labels, snooze, drafts, files, send later and all mail of your mailboxes start after the database updates 0029, 0030 and 0031.</p>}
      </div>
    </>
  );
}

export default function InboxPage({ searchParams }: PageProps<"/inbox">) {
  return (
    <>
      <PageHeader title="Inbox" description="Your conversations from all connected mailboxes, in one place." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
