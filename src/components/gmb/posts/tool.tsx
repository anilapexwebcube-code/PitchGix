"use client";
// The Posts calendar of one business: what waits for a person, the month, the drafts, auto posting, client approval,
// and what Google shows.
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button, Card, EmptyState, Field, Select } from "@/components/ui";
import { GlowButton } from "@/components/premium";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { Dialog, useRun } from "@/components/gmb/reviews/shared";
import type { ApprovalItem, CalPost, GooglePost, PhotoItem, QueueDay } from "@/lib/gmb/posts/types";
import { approvePostsAction, googlePostsAction, saveZoneAction } from "@/app/(app)/gmb/posts/actions";
import { ApprovalCard } from "./approval";
import { Calendar } from "./calendar";
import { Editor } from "./editor";
import { GooglePosts } from "./google-posts";
import { PostRow, isWaiting } from "./parts";
import { PlanCard, type SavedPlan } from "./plan";

const LIST = 8;

export function PostsTool({ client, posts, plan, queue, photos, pictures, approvals, mailboxes, timezones, connected, aiOn, reachable, open }: {
  client: { id: string; name: string; website: string }; posts: CalPost[]; plan: SavedPlan; queue: QueueDay[]; photos: PhotoItem[]; pictures: { used: number; max: number };
  approvals: ApprovalItem[]; mailboxes: { id: string; email: string }[]; timezones: string[]; connected: boolean; aiOn: boolean; reachable: boolean; open: { post?: string; fresh?: boolean };
}) {
  const tz = plan.timezone, router = useRouter(), path = usePathname(), ask = useConfirm();
  const [edit, setEdit] = useState<{ post: CalPost | null; day: string } | null>(() => { const p = open.post ? posts.find((x) => x.id === open.post) : null; return p ? { post: p, day: "" } : open.fresh ? { post: null, day: "" } : null; });
  const [google, setGoogle] = useState<GooglePost[] | null>(null);
  const [gError, setGError] = useState("");
  const [zone, setZone] = useState("");
  const [all, setAll] = useState(false);
  const { busy, run } = useRun();

  const load = useCallback(() => {
    googlePostsAction(client.id).then((r) => { if (r.ok) setGoogle(r.posts); else setGError(r.error); }).catch(() => setGError("We couldn't reach the server. Check your connection and try again."));
  }, [client.id]);
  useEffect(() => { if (connected) load(); }, [connected, load]);

  const waiting = posts.filter(isWaiting), rest = posts.filter((p) => p.status !== "posted" && !isWaiting(p));
  // what needs a person first, then by day
  const rank = (p: CalPost) => (["due", "failed"].includes(p.status) || p.returnedAt ? 0 : 1);
  const list = [...rest].sort((a, b) => rank(a) - rank(b));
  const editable = (p: CalPost) => { if (["draft", "scheduled", "due", "failed"].includes(p.status)) setEdit({ post: p, day: "" }); else toast.error("This post is on Google already."); };
  const close = () => { setEdit(null); if (open.post || open.fresh) router.replace(path, { scroll: false }); };
  const row = (p: CalPost) => <PostRow key={p.id} clientId={client.id} post={p} tz={tz} connected={connected} onEdit={editable} />;

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <GlowButton type="button" onClick={() => setEdit({ post: null, day: "" })} className="text-sm"><Icon name="plus" size={15} />New post</GlowButton>
          <Button type="button" variant="ghost" onClick={() => setZone(tz)}><Icon name="globe" size={14} />{tz.replace(/_/g, " ")}</Button>
        </div>
        {waiting.length > 0 && (
          <Card padded={false} title={`${waiting.length} planned ${waiting.length === 1 ? "post waits" : "posts wait"} for you`} description="A post that is not approved does not go out." actions={<Button type="button" size="sm" disabled={!!busy} onClick={async () => {
            if (!(await ask({ title: `Approve all ${waiting.length}?`, message: "Each one goes out at its time.", confirmLabel: "Approve all" }))) return;
            const r = await run("all", () => approvePostsAction(client.id, "all"));
            if (r) toast.success(`${r.done} approved.${r.skipped ? ` ${r.skipped} still need a change: open them.` : ""}`);
          }}><Icon name="check" size={14} />Approve all</Button>}>
            <ul className="divide-y divide-line">{(all ? waiting : waiting.slice(0, 3)).map(row)}</ul>
            {waiting.length > 3 && <p className="border-t border-line px-4 py-3"><button type="button" onClick={() => setAll(!all)} className="text-sm font-semibold text-brand-700 hover:underline">{all ? "Show fewer" : `Show all ${waiting.length}`}</button></p>}
          </Card>
        )}
        <Calendar clientId={client.id} posts={posts} google={google ?? []} tz={tz} connected={connected} onNew={(day) => setEdit({ post: null, day })} onEdit={editable} />
        <Drafts rows={list} row={row} posted={posts.filter((p) => p.status === "posted").length} />
        {connected && <GooglePosts clientId={client.id} posts={google} error={gError} tz={tz} onGone={(n) => setGoogle((g) => g?.filter((x) => x.name !== n) ?? null)} onReload={() => { setGoogle(null); setGError(""); load(); }} />}
      </div>
      <div className="min-w-0 space-y-5">
        <PlanCard clientId={client.id} plan={plan} queue={queue} photos={photos} connected={connected} aiOn={aiOn} onOpenPost={(id) => { const p = posts.find((x) => x.id === id); if (p) editable(p); }} />
        <ApprovalCard clientId={client.id} tz={tz} live={approvals} mailboxes={mailboxes} reachable={reachable} />
      </div>
      {edit && <Editor key={edit.post?.id ?? "new"} client={client} post={edit.post} day={edit.day} tz={tz} connected={connected} aiOn={aiOn} photos={photos} pictures={pictures} onClose={close} />}
      {zone && (
        <Dialog title="Time zone of the business" description="Days and times on this calendar are in this time zone." onClose={() => setZone("")}>
          <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await run("zone", () => saveZoneAction(client.id, zone), "Time zone saved.")) setZone(""); }}>
            <Field label="Time zone" hint="Posts that are planned already go out at the same moment as before."><Select value={zone} onChange={(e) => setZone(e.target.value)} className="w-full">{[...new Set([tz, ...timezones])].map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</Select></Field>
            <Button disabled={!!busy}>{busy ? "Saving…" : "Save"}</Button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

function Drafts({ rows, row, posted }: { rows: CalPost[]; row: (p: CalPost) => React.ReactNode; posted: number }) {
  const [all, setAll] = useState(false);
  return (
    <Card padded={false} title="Drafts and planned posts" description={posted ? `${posted} ${posted === 1 ? "post" : "posts"} went up from here in the last year` : "Everything that is not on Google yet"}>
      {rows.length ? <ul className="divide-y divide-line">{(all ? rows : rows.slice(0, LIST)).map(row)}</ul> : <EmptyState title="Nothing planned" description="Press a day on the calendar to write a post for it." />}
      {rows.length > LIST && <p className="border-t border-line px-4 py-3"><button type="button" onClick={() => setAll(!all)} className="text-sm font-semibold text-brand-700 hover:underline">{all ? "Show fewer" : `Show all ${rows.length}`}</button></p>}
    </Card>
  );
}
