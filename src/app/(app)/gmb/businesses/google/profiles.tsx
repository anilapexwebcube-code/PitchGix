"use client";
// Business profiles: the connected Google accounts on the left, the chosen account's locations on the right
// (tick to add, untick to remove), and the client invite link.
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { Badge, buttonClass } from "@/components/ui";
import { Icon } from "@/components/icons";
import { CountUp, ShimmerText } from "@/components/premium";
import type { AccountBlock, ProfileRow } from "@/lib/gmb/gbp";
import { addProfilesAction, disconnectAction, loadProfilesAction, newInviteAction, removeProfileAction, sendInviteAction } from "./actions";

type Conn = { id: string; googleEmail: string; invited: boolean; lastError: string | null; createdAt: string; added: number; ownerName: string | null; mine: boolean };
type InviteProps = { url: string; expires: string; mailboxes: { id: string; email: string }[]; ready: boolean; className?: string; stacked?: boolean };
const STATUS: Record<string, string> = { CLOSED_TEMPORARILY: "Temporarily closed", CLOSED_PERMANENTLY: "Permanently closed" };
const plural = (n: number, w: string) => `${n.toLocaleString()} ${n === 1 ? w : `${w}s`}`;
const nameOf = (r: ProfileRow) => r.title || "This profile";

export function ProfilesWorkspace({ connections, selected, notice, showOwner, invite, ready }: {
  connections: Conn[]; selected: string; notice: { ok: boolean; text: string } | null; showOwner: boolean; invite: InviteProps; ready: boolean;
}) {
  const [active, setActive] = useState(() => connections.find((c) => c.id === selected)?.id ?? connections[0]?.id ?? "");
  const [accounts, setAccounts] = useState<AccountBlock[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [counts, setCounts] = useState(() => Object.fromEntries(connections.map((c) => [c.id, c.added])));
  const ask = useConfirm();
  const conn = connections.find((c) => c.id === active) ?? null;

  useEffect(() => {
    if (notice) toast(notice.text, notice.ok ? "ok" : "error");
    // the notice came from the address: take it out so a reload does not show it again
    const u = new URL(window.location.href);
    ["gbp", "account", "reason"].forEach((k) => u.searchParams.delete(k));
    window.history.replaceState(null, "", u);
  }, [notice]);

  useEffect(() => {
    if (!active) return;
    const u = new URL(window.location.href);
    u.searchParams.set("connection", active);
    window.history.replaceState(null, "", u);
    if (!ready) return;
    let gone = false;
    startLoading(async () => {
      setAccounts(null); setError(null);
      const r = await loadProfilesAction(active);
      if (gone) return;
      if (r.ok) setAccounts(r.accounts); else setError(r.error);
    });
    return () => { gone = true; };
  }, [active, ready]);

  const all = useMemo(() => (accounts ?? []).flatMap((a) => a.locations), [accounts]);
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter((r) => `${r.title} ${r.address} ${r.category}`.toLowerCase().includes(q)) : all;
  }, [all, query]);
  const addedCount = all.filter((r) => r.added).length;
  const notAdded = found.filter((r) => !r.added);
  const failed = (accounts ?? []).filter((a) => a.error);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const patch = (names: Set<string>, change: Partial<ProfileRow> | ((r: ProfileRow) => Partial<ProfileRow>)) =>
    setAccounts((list) => list && list.map((a) => ({ ...a, locations: a.locations.map((r) => (names.has(r.name) ? { ...r, ...(typeof change === "function" ? change(r) : change) } : r)) })));

  async function add(rows: ProfileRow[]) {
    if (!conn || !rows.length) return;
    setBusy(rows.length === 1 ? rows[0].name : "all");
    const r = await addProfilesAction(conn.id, rows.map((x) => ({ account: x.account, location: x.name })));
    setBusy(null);
    if (!r.ok) { toast(r.error, "error"); return; }
    const ids = new Map(r.added.map((x) => [x.location, x.businessId]));
    patch(new Set(ids.keys()), (row) => ({ added: true, removed: false, businessId: ids.get(row.name) ?? null }));
    setCounts((c) => ({ ...c, [conn.id]: (c[conn.id] ?? 0) + r.added.length }));
    const one = r.added.length === 1 ? r.added[0].title || "The profile" : null;
    toast(`${one ? `${one} is added` : `${plural(r.added.length, "profile")} added`}. Businesses lists ${one ? "it" : "them"} now.${r.failed ? ` ${plural(r.failed, "profile")} could not be read from Google.` : ""}`, r.failed ? "warning" : "ok");
  }

  async function remove(row: ProfileRow) {
    if (!conn) return;
    const name = nameOf(row);
    const ok = await ask({
      title: `Remove ${name} from Business accounts?`, tone: "danger", confirmLabel: "Remove it", cancelLabel: "Keep it",
      message: (
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Nothing changes on Google. The profile stays exactly as it is there.</li>
          <li>{name} stays in Businesses, with its map scans and audits.</li>
          <li>It stays in this list marked Removed, with Add back if you change your mind.</li>
        </ul>
      ),
    });
    if (!ok) return;
    setBusy(row.name);
    const r = await removeProfileAction(conn.id, row.name);
    setBusy(null);
    if (!r.ok) { toast(r.error ?? "That did not work.", "error"); return; }
    patch(new Set([row.name]), { added: false, removed: true, businessId: null });
    setCounts((c) => ({ ...c, [conn.id]: Math.max(0, (c[conn.id] ?? 1) - 1) }));
    toast(`${name} is removed. Add back brings it back.`);
  }

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-3">
        {/* Google accounts */}
        <section className="rounded-2xl border border-line bg-surface shadow-sm">
          <header className="border-b border-line px-4 py-3">
            <h2 className="font-semibold text-slate-900">Google accounts</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              <CountUp to={connections.length} duration={0.8} /> connected · <CountUp to={total} duration={0.8} /> {total === 1 ? "profile" : "profiles"} added
            </p>
          </header>
          <ul className="divide-y divide-line">
            {connections.map((c) => {
              const on = c.id === active;
              return (
                <li key={c.id} className={`flex items-center gap-2 px-3 py-2.5 ${on ? "bg-brand-50/70 dark:bg-brand-500/10" : ""}`}>
                  <button type="button" onClick={() => setActive(c.id)} aria-current={on ? "true" : undefined}
                    className={`min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left transition hover:bg-surface-2 ${on ? "ring-1 ring-brand-500/40" : ""}`}>
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-slate-900">{c.googleEmail}</span>
                      {c.invited && <Badge tone="violet">Client</Badge>}
                    </span>
                    <span className={`block truncate text-xs ${c.lastError ? "font-medium text-red-600" : "text-slate-500"}`}>
                      {c.lastError ? "Needs reconnecting" : counts[c.id] ? `${plural(counts[c.id], "profile")} added` : `Connected ${new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, nothing added yet`}
                    </span>
                    {showOwner && <span className="block truncate text-xs text-slate-500">Connected by <span className="font-semibold text-slate-700">{c.mine ? "you" : c.ownerName ?? "a removed user"}</span></span>}
                  </button>
                  <InlineAction action={disconnectAction} fields={{ id: c.id }} label="Disconnect" pendingText="Disconnecting…"
                    confirm={{ title: `Disconnect ${c.googleEmail}?`, message: "PitchGix stops reading its Business Profiles and Google forgets the permission. The businesses you added stay in Businesses. You can connect it again at any time.", confirmLabel: "Disconnect", tone: "danger" }} />
                </li>
              );
            })}
          </ul>
        </section>

        {/* Profiles of the chosen account */}
        <section className="min-w-0 rounded-2xl border border-line bg-surface shadow-sm lg:col-span-2">
          <header className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="font-semibold text-slate-900">Profiles</h2>
              <p className="mt-0.5 truncate text-xs text-slate-500">{conn?.googleEmail ?? "Choose a Google account"}</p>
              {accounts && <p className="mt-1 text-sm text-slate-700"><span className="font-semibold tabular-nums">{addedCount}</span> of <span className="font-semibold tabular-nums">{all.length}</span> added</p>}
            </div>
            <label className="relative w-full sm:w-64">
              <span className="sr-only">Search locations</span>
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" size={16} /></span>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search locations" type="search"
                className="h-10 w-full rounded-xl border border-line bg-surface pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
            </label>
          </header>
          <p className="border-b border-line bg-surface-2/60 px-4 py-2.5 text-sm text-slate-700">Tick a profile to add it. Only ticked profiles are saved in PitchGix, each as a business in <Link href="/gmb/businesses" className="font-medium text-brand-600 hover:underline">Businesses</Link>.</p>

          {!ready ? (
            <p className="p-8 text-center text-sm text-slate-500">Connecting is switched off for now, so the locations can&apos;t be read.</p>
          ) : loading || (!accounts && !error) ? (
            <div className="p-10 text-center text-sm"><ShimmerText>Reading locations from Google</ShimmerText></div>
          ) : error ? (
            <div role="alert" className="m-4 flex gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              <span className="mt-0.5 shrink-0"><Icon name="alert" size={16} /></span>
              <div className="min-w-0">
                <p>{error}</p>
                {conn?.lastError && <a href="/api/oauth/google/gbp" className={`${buttonClass("secondary", "sm")} mt-2`}>Reconnect Google</a>}
              </div>
            </div>
          ) : (
            <>
              {failed.map((a) => (
                <p key={a.name} className="flex gap-2.5 border-b border-line px-4 py-3 text-sm text-slate-700">
                  <span className="mt-0.5 shrink-0 text-amber-600"><Icon name="alert" size={16} /></span>
                  <span>Could not read locations for {a.accountName || a.name}: {a.error}</span>
                </p>
              ))}
              {all.length === 0 && !failed.length ? (
                <p className="p-8 text-center text-sm text-slate-500">This Google account does not manage any Business Profile locations yet. Ask the profile owner to add it as a manager, or connect a different account.</p>
              ) : (
                <>
                  {notAdded.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
                      <span className="mr-auto text-xs text-slate-500">{query.trim() ? `For the ${plural(found.length, "profile")} found` : "For every profile in this account"}</span>
                      <button type="button" disabled={!!busy} onClick={() => add(notAdded)} className={buttonClass("secondary", "sm")}>
                        {busy === "all" ? "Adding…" : `Add all (${notAdded.length})`}
                      </button>
                    </div>
                  )}
                  <div role="table" aria-label="Profiles of this Google account">
                    <div role="row" className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1.5fr)_5.5rem_7rem] gap-3 border-b border-line px-4 py-2 text-xs font-semibold text-slate-500 sm:grid">
                      <span role="columnheader">Location</span><span role="columnheader">Address</span><span role="columnheader">Verified</span><span role="columnheader">Added</span>
                    </div>
                    {found.map((r) => <Row key={`${r.account}/${r.name}`} r={r} busy={busy === r.name || busy === "all"} disabled={!!busy} onAdd={() => add([r])} onRemove={() => remove(r)} />)}
                  </div>
                  {all.length > 0 && found.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No location matches &ldquo;{query}&rdquo;.</p>}
                </>
              )}
            </>
          )}
        </section>
      </div>
      <InviteCard {...invite} />
    </div>
  );
}

function Row({ r, busy, disabled, onAdd, onRemove }: { r: ProfileRow; busy: boolean; disabled: boolean; onAdd: () => void; onRemove: () => void }) {
  return (
    <div role="row" className="flex flex-col gap-2 border-b border-line px-4 py-3 last:border-b-0 sm:grid sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.5fr)_5.5rem_7rem] sm:items-center sm:gap-3">
      <div role="cell" className="min-w-0">
        {r.added && r.businessId
          ? <Link href={`/gmb/businesses/${r.businessId}`} className="font-semibold text-brand-600 hover:underline">{r.title || "Untitled location"}</Link>
          : <span className="font-semibold text-slate-900">{r.title || "Untitled location"}</span>}
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {r.category && <span className="rounded-full border border-line px-2 py-0.5 text-xs text-slate-600">{r.category}</span>}
          {STATUS[r.status] && <span className="rounded-full border border-red-300 px-2 py-0.5 text-xs text-red-600 dark:border-red-500/50">{STATUS[r.status]}</span>}
          {r.removed && <Badge tone="gray">Removed</Badge>}
          {r.accountName && <span className="text-xs text-slate-500">Account: {r.accountName}</span>}
        </div>
      </div>
      <div role="cell" className="min-w-0 text-sm text-slate-600">
        <p className="flex min-w-0 items-start gap-1.5"><span className="mt-0.5 shrink-0 text-slate-400"><Icon name="pin" size={14} /></span><span>{r.address || (r.serviceAreaOnly ? "Service-area business" : "No address on the profile")}</span></p>
        {(r.phone || r.website || r.mapsUrl) && (
          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
            {r.phone && <span className="flex items-center gap-1"><Icon name="phone" size={12} />{r.phone}</span>}
            {r.website && <a href={r.website} target="_blank" rel="noopener noreferrer nofollow" className="flex min-w-0 items-center gap-1 text-brand-600 hover:underline"><Icon name="globe" size={12} /><span className="max-w-[10rem] truncate">{r.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</span></a>}
            {r.mapsUrl && <a href={r.mapsUrl} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-1 text-brand-600 hover:underline"><Icon name="external" size={12} />Maps</a>}
          </p>
        )}
      </div>
      <div role="cell" className="text-sm">
        <span className="text-slate-500 sm:hidden">Verified: </span>
        <span title="Google says the owner can manage this profile: verified and in good standing">
          {r.verified === true ? <span className="font-medium text-emerald-600">Yes</span> : r.verified === false ? <span className="font-medium text-amber-600">No</span> : <span className="text-slate-400">–</span>}
        </span>
      </div>
      <div role="cell">
        <label className={`flex items-center gap-2 ${disabled ? "cursor-wait" : "cursor-pointer"}`}>
          <input type="checkbox" className="h-4 w-4 cursor-pointer accent-brand-600" checked={r.added} disabled={disabled}
            onChange={(e) => (e.target.checked ? onAdd() : onRemove())}
            aria-label={r.added ? `${nameOf(r)} is added. Untick to remove it` : `Add ${nameOf(r)}`} />
          <span className="text-sm text-slate-600">{busy ? <ShimmerText>Saving</ShimmerText> : r.added ? "Added" : r.removed ? "Add back" : "Add"}</span>
        </label>
      </div>
    </div>
  );
}

export function InviteCard({ url, expires, mailboxes, ready, className = "", stacked = false }: InviteProps) {
  const [copied, setCopied] = useState(false);
  const [renewing, startRenew] = useTransition();
  const ask = useConfirm();
  async function renew() {
    if (!(await ask({ title: "Make a new link?", message: "The old link stops working, also in emails you already sent.", confirmLabel: "Make a new link" }))) return;
    startRenew(async () => {
      const r = await newInviteAction();
      if (r?.error) toast(r.error, "error"); else if (r?.message) toast(r.message);
    });
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2500); toast("Link copied."); }
    catch { toast("Could not copy. Select the link and copy it yourself.", "error"); }
  }
  const until = expires ? new Date(expires).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
  return (
    <section className={`rounded-2xl border border-line bg-surface shadow-sm ${className}`}>
      <header className="border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><span className="text-brand-600"><Icon name="share" size={16} /></span>Invite a client to connect</h2>
        <p className="mt-0.5 text-sm text-slate-500">Send this link to a client. They sign in with Google, and their account lands here, in your list.</p>
      </header>
      <div className={`grid gap-5 p-4 ${stacked ? "" : "md:grid-cols-2"}`}>
        <div className="min-w-0">
          <label htmlFor="gbp-invite-link" className="mb-1 block text-xs font-medium text-slate-500">Your connect link</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input id="gbp-invite-link" readOnly value={url} placeholder={ready ? "Loading the link" : "Available once connecting is switched on"} onFocus={(e) => e.currentTarget.select()}
              className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 font-mono text-xs text-slate-700" />
            <button type="button" onClick={copy} disabled={!url} className={`${buttonClass("secondary", "sm")} h-10 shrink-0 ${copied ? "!border-emerald-500 !text-emerald-600" : ""}`} aria-live="polite">
              <Icon name={copied ? "check" : "copy"} size={15} />{copied ? "Copied" : "Copy"}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            {until && <span>Works until {until}. You never see the client&apos;s password.</span>}
            {url && <button type="button" onClick={renew} disabled={renewing} className="font-semibold text-brand-600 hover:underline disabled:opacity-60">{renewing ? "Making a new link…" : "Make a new link"}</button>}
          </div>
        </div>
        <ActionForm action={sendInviteAction} resetOnSuccess className="min-w-0">
          <label htmlFor="gbp-invite-email" className="mb-1 block text-xs font-medium text-slate-500">Or email it to the client</label>
          {mailboxes.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-slate-600">Connect a <Link href="/mailboxes" className="font-medium text-brand-600 hover:underline">mailbox</Link> to email the link from your own address, or copy the link.</p>
          ) : (
            <>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input id="gbp-invite-email" name="email" type="email" inputMode="email" autoComplete="off" required placeholder="client@business.com" disabled={!url}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
                <SubmitButton size="sm" pendingText="Sending…" className="h-10 shrink-0"><Icon name="send" size={15} />Send the invite</SubmitButton>
              </div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input name="note" maxLength={500} placeholder="A short note for the email (optional)" disabled={!url}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
                <label className="sr-only" htmlFor="gbp-invite-from">Send from</label>
                <select id="gbp-invite-from" name="mailbox" defaultValue={mailboxes[0]?.id} disabled={!url}
                  className="h-10 min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-slate-700 sm:max-w-[14rem]">
                  {mailboxes.map((m) => <option key={m.id} value={m.id}>From {m.email}</option>)}
                </select>
              </div>
            </>
          )}
        </ActionForm>
      </div>
    </section>
  );
}
