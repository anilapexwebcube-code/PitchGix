// The Posts calendar of one business.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { aiEnabled } from "@/lib/ai";
import { isAdmin } from "@/lib/scope";
import { requireTool } from "@/lib/auth";
import { env } from "@/lib/env";
import { isPublicBase } from "@/lib/tracking";
import { gbpEnabled } from "@/lib/gmb/gbp-api";
import { listApprovals } from "@/lib/gmb/posts/approval";
import { ensurePlan, listCalendar, listPhotos, picturesUsed, planQueue } from "@/lib/gmb/posts/store";
import { loadClient, profileOf } from "@/lib/gmb/reviews/store";
import { Notice, PageHeader, PanelSkeleton, buttonClass } from "@/components/ui";
import { Icon } from "@/components/icons";
import { OwnerNote } from "@/components/owner";
import { PostsTool } from "@/components/gmb/posts/tool";

export const metadata = { title: "Posts calendar" };
export const maxDuration = 60;

async function Body({ params, searchParams }: { params: Promise<{ clientId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_posts");
  const [{ clientId }, sp] = await Promise.all([params, searchParams]);
  const c = await loadClient(u, clientId);
  if (!c) notFound();
  const plan = await ensurePlan(c.id);
  const [posts, queue, photos, pictures, approvals, profile, aiOn, mailboxes] = await Promise.all([
    listCalendar(c.id), planQueue(plan), listPhotos(c.id), picturesUsed(u.id), listApprovals(c.id, plan.timezone), profileOf(c.id), aiEnabled(),
    c.createdBy ? db.select({ id: t.mailboxes.id, email: t.mailboxes.email }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, c.createdBy)).orderBy(asc(t.mailboxes.email)) : [],
  ]);
  return (
    <div>
      <PageHeader back={{ href: "/gmb/posts", label: "Posts calendar" }} title={c.name} description={c.address || undefined} by={<OwnerNote viewer={u} by={[["Added by", c.createdBy]]} />}
        actions={u.tools.includes("gmb_reviews") ? <Link href={`/gmb/reviews/${c.id}`} className={buttonClass("secondary")}><Icon name="reviews" size={15} />Make a post from a review</Link> : undefined} />
      <div className="space-y-5">
        {!profile && <Notice tone="amber">{gbpEnabled() ? <>This business is not connected to its Google profile. PitchGix reminds you when a post is due, and you put it up by hand. <Link href="/gmb/businesses/google" className="font-semibold underline">Connect it</Link> and posts go up on their own.</> : `${isAdmin(u) ? "Google has not approved this app for posting yet. Until then " : ""}PitchGix reminds you when a post is due, and you put it up by hand with the words and the picture from here.`}</Notice>}
        <PostsTool client={{ id: c.id, name: c.name, website: /^https?:\/\//i.test(c.website) ? c.website : "" }} posts={posts} queue={queue} photos={photos} pictures={pictures} approvals={approvals} mailboxes={mailboxes}
          plan={{ enabled: plan.enabled, saved: plan.saved, lastError: plan.lastError, timezone: plan.timezone, days: plan.days, monthly: plan.monthly, hour: plan.hour, topics: plan.topics, imageMode: plan.imageMode, cta: plan.cta, approve: plan.approve }}
          timezones={Intl.supportedValuesOf("timeZone")} connected={!!profile} aiOn={aiOn} reachable={isPublicBase(env.appUrl)} open={{ post: typeof sp.post === "string" ? sp.post : undefined, fresh: sp.new === "1" }} />
      </div>
    </div>
  );
}

export default function Page(props: PageProps<"/gmb/posts/[clientId]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body {...props} /></Suspense>;
}
