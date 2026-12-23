"use client";
// The images of the campaigns, with their analysis and alt text. Only admins change them.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, Input, Select, buttonClass, cx } from "@/components/ui";
import type { CampaignChoice, CampaignImage } from "@/lib/link-building/links";
import { useAct } from "../../link/steps";
import { linkCampaign, uploadImage } from "../../link/client";

const KIND = { logo: "Logo", gallery: "Gallery", link: "For links" };
const fileSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

function ImageCard({ image: i, admin }: { image: CampaignImage; admin: boolean }) {
  const { pending, act } = useAct(), ask = useConfirm(), [alt, setAlt] = useState(i.alt);
  const src = `/api/link-campaigns/${i.campaignId}/media/${i.id}`;
  const remove = async () => {
    if (await ask({ title: "Remove this image?", message: `"${i.name}" is deleted.${i.links.length ? ` ${i.links.length === 1 ? "One link uses" : `${i.links.length} links use`} it and will have no image.` : ""} This cannot be undone.`, confirmLabel: "Remove image", tone: "danger" })) act(() => linkCampaign.removeImage(i.campaignId, i.id));
  };
  return (
    <li className="flex min-w-0 flex-col rounded-xl border border-line">
      <a href={src} target="_blank" rel="noopener noreferrer" title="Open the image" className="block overflow-hidden rounded-t-xl bg-slate-100">
        {/* eslint-disable-next-line @next/next/no-img-element -- a private image from the database */}
        <img src={src} alt={i.alt || i.name} loading="lazy" className="h-40 w-full object-contain" />
      </a>
      <div className="flex flex-1 flex-col gap-3 p-4 text-sm">
        <div>
          <p className="truncate font-medium text-slate-900" title={i.name}>{i.name}</p>
          <p className="text-xs text-slate-500">{i.mime.replace("image/", "").replace("jpeg", "jpg").toUpperCase()}{i.width ? `, ${i.width} × ${i.height}` : ""}, {fileSize(i.size)}</p>
          <p className="mt-1 truncate text-xs text-slate-600"><Link href={`/campaigns/link/${i.campaignId}`} className="hover:text-brand-700 hover:underline">{i.campaign}</Link>, {KIND[i.kind].toLowerCase()}</p>
        </div>
        {admin ? <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); act(() => linkCampaign.saveAlt(i.campaignId, i.id, alt)); }}>
          <label className="min-w-0 flex-1"><span className="mb-1 block text-xs font-medium text-slate-700">Alt text</span><Input value={alt} maxLength={300} onChange={(e) => setAlt(e.target.value)} placeholder="What the image shows" /></label>
          {alt.trim() !== i.alt && <Button type="submit" variant="secondary" disabled={pending}>Save</Button>}
        </form> : <p className="break-words"><span className="block text-xs font-medium text-slate-700">Alt text</span>{i.alt || <span className="text-slate-500">None</span>}</p>}
        {i.advice.length ? <div><Badge dot tone="amber">{i.advice.length} to improve</Badge><ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-600">{i.advice.map((x) => <li key={x}>{x}</li>)}</ul></div> : <div><Badge dot tone="green">Ready to use</Badge></div>}
        <div className="mt-auto flex items-center justify-between gap-2 text-xs text-slate-600">
          {i.links.length ? <ul className="min-w-0 space-y-0.5">{i.links.slice(0, 3).map((l) => <li key={l.id} className="truncate">{l.url ? <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{l.title}</a> : l.title}</li>)}{i.links.length > 3 && <li>and {i.links.length - 3} more</li>}</ul> : <span>Not used by a link</span>}
          {!admin ? null : i.kind === "link" ? <Button size="sm" variant="ghost" disabled={pending} onClick={remove}>Remove</Button> : <Link href={`/campaigns/new?id=${i.campaignId}`} className={buttonClass("ghost", "sm")}>Change in setup</Link>}
        </div>
      </div>
    </li>
  );
}

export function ImageGrid({ images, campaigns, campaign, admin }: { images: CampaignImage[]; campaigns: CampaignChoice[]; campaign: string; admin: boolean }) {
  const router = useRouter(), [loading, start] = useTransition(), [busy, setBusy] = useState(false), [improve, setImprove] = useState(false);
  const shown = improve ? images.filter((i) => i.advice.length) : images;
  const upload = async (files: File[]) => {
    setBusy(true);
    let done = 0;
    for (const f of files) {
      const r = await uploadImage(campaign, "link", f);
      if ("error" in r) toast.error(`${f.name}: ${r.error}`); else done++;
    }
    setBusy(false);
    if (done) { toast.success(done === 1 ? "Image added." : `${done} images added.`); router.refresh(); }
  };
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-4">
        <Select value={campaign} onChange={(e) => { const id = e.target.value; start(() => router.replace(`/campaigns/links/images${id ? `?campaign=${id}` : ""}`, { scroll: false })); }} aria-label="Campaign" className="w-full sm:w-64">
          <option value="">All campaigns</option>
          {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={improve} onChange={(e) => setImprove(e.target.checked)} />Only images to improve</label>
        {admin && <div className="sm:ml-auto">
          {campaign ? (
            <label className={cx(buttonClass(), "cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-500", busy && "pointer-events-none opacity-50")}>
              {busy ? "Uploading…" : "Upload Images"}
              <input type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
            </label>
          ) : <span className="text-sm text-slate-500">Choose a campaign to upload images.</span>}
        </div>}
      </div>
      <div aria-busy={loading} className={cx("transition-opacity", loading && "opacity-60")}>
        {shown.length ? <ul className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">{shown.map((i) => <ImageCard key={i.id} image={i} admin={admin} />)}</ul>
          : <EmptyState title={images.length ? "Nothing to improve" : "No images yet"} description={images.length ? "Every image here is ready to use." : "Images from Business Setup and from your links appear here."} />}
      </div>
    </Card>
  );
}
