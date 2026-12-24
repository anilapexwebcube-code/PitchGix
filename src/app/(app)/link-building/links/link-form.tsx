"use client";
// Adding a link by hand, or changing one.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/toast";
import { Button, Field, Input, Select, cx } from "@/components/ui";
import type { CampaignChoice, MyLink } from "@/lib/link-building/links";
import { Popup } from "../new/campaign-strategy";
import { KINDS, MODULES, type ModuleKind } from "@/lib/link-building/strategy-data";
import { parseUrl } from "@/lib/link-building/wizard-data";
import { linkCampaign, loadImages, uploadImage, type ImageChoice } from "../client";

export function LinkForm({ link, publish = false, campaigns, campaign, today, onClose }: { link: MyLink | null; /** opens a planned link as published */ publish?: boolean; campaigns: CampaignChoice[]; campaign: string; today: string; onClose: () => void }) {
  const router = useRouter(), plan = link?.source === "plan";
  const [campaignId, setCampaign] = useState(link?.campaignId ?? (campaign || (campaigns.length === 1 ? campaigns[0].id : "")));
  const site = campaigns.find((c) => c.id === campaignId)?.website ?? "";
  const [x, setX] = useState({
    kind: link?.kind ?? ("niche" as ModuleKind), posted: link && !publish ? link.status === "posted" : true, title: link?.title ?? "", url: link?.url ?? "",
    /** null = the campaign's website */
    targetUrl: link?.targetUrl ?? (null as string | null), anchorText: link?.anchorText ?? "", date: link && !publish ? link.date : today, imageId: link?.image?.id ?? null,
  });
  const set = (change: Partial<typeof x>) => setX((old) => ({ ...old, ...change }));
  const [images, setImages] = useState<{ of: string; list: ImageChoice[] } | null>(null);
  const [busy, setBusy] = useState<"save" | "upload" | null>(null), [error, setError] = useState("");
  useEffect(() => {
    if (!campaignId) return;
    let on = true;
    loadImages(campaignId).then((r) => { if (on) setImages({ of: campaignId, list: "error" in r ? [] : r.images }); });
    return () => { on = false; };
  }, [campaignId]);
  const mine = images?.of === campaignId ? images.list : [], target = x.targetUrl ?? site;

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy("upload"); setError("");
    const r = await uploadImage(campaignId, "link", file);
    setBusy(null);
    if ("error" in r) return setError(r.error);
    setImages({ of: campaignId, list: [...mine, { ...r, alt: "" }] });
    set({ imageId: r.id });
  };
  const save = async () => {
    const wrong = !campaignId ? "Choose a campaign." : x.posted && !parseUrl(x.url) ? "Enter the full address of the published page, starting with https://"
      : !parseUrl(target) ? "Enter the full address of the page it links to, starting with https://" : !x.date ? "Choose a date." : x.posted && x.date > today ? "A published link cannot have a date in the future." : "";
    if (wrong) return setError(wrong);
    setBusy("save"); setError("");
    const r = await linkCampaign.saveLink({ ...x, url: x.posted ? x.url.trim() : "", targetUrl: target.trim() }, link ? { id: link.id } : { campaignId });
    setBusy(null);
    if (!r?.ok) return setError(r?.error ?? "Something went wrong.");
    toast.success(r.message ?? "Saved.");
    router.refresh();
    onClose();
  };
  return (
    <Popup title={link ? "Edit link" : "Add a link"} onClose={onClose}>
      <form className="mt-4 space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        {plan ? <p className="text-sm text-slate-600">This {MODULES[x.kind].label} link is part of the plan of {link.campaign}. It should link to <span className="break-all font-medium text-slate-900">{x.targetUrl}</span>{x.anchorText ? <> with the text <span className="font-medium text-slate-900">{x.anchorText}</span></> : null}.</p> : <>
          <Field label="Campaign" hint={link ? "A link stays in its campaign." : undefined}>
            <Select value={campaignId} disabled={!!link} onChange={(e) => { setCampaign(e.target.value); set({ imageId: null }); }}>
              <option value="">Choose a campaign</option>
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Link type"><Select value={x.kind} onChange={(e) => set({ kind: e.target.value as ModuleKind })}>{KINDS.map((k) => <option key={k} value={k}>{MODULES[k].label}</option>)}</Select></Field>
        </>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status"><Select value={x.posted ? "posted" : "planned"} onChange={(e) => { const posted = e.target.value === "posted"; set({ posted, date: link && posted === (link.status === "posted") ? link.date : today }); }}><option value="posted">Published (live)</option><option value="planned">Planned</option></Select></Field>
          {(x.posted || !plan) && <Field label={x.posted ? "Published on" : "Planned for"}><Input type="date" value={x.date} max={x.posted ? today : undefined} onChange={(e) => set({ date: e.target.value })} /></Field>}
        </div>
        {x.posted && <Field label="Address of the published page"><Input type="url" value={x.url} maxLength={2000} placeholder="https://" onChange={(e) => set({ url: e.target.value })} /></Field>}
        <Field label="Page title (optional)" hint={x.posted ? "If left empty, a page check fills it in." : undefined}><Input value={x.title} maxLength={300} onChange={(e) => set({ title: e.target.value })} /></Field>
        {!plan && <>
          <Field label="Links to"><Input type="url" value={target} maxLength={2000} placeholder="https://" onChange={(e) => set({ targetUrl: e.target.value })} /></Field>
          <Field label="Anchor text (optional)"><Input value={x.anchorText} maxLength={200} onChange={(e) => set({ anchorText: e.target.value })} /></Field>
        </>}
        {campaignId && (
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-slate-700">Image (optional)</legend>
            <div className="flex max-h-40 flex-wrap items-center gap-2 overflow-y-auto p-0.5">
              {mine.map((i) => (
                <button key={i.id} type="button" title={i.name} aria-label={`Use ${i.name}`} aria-pressed={x.imageId === i.id} onClick={() => set({ imageId: x.imageId === i.id ? null : i.id })} className={cx("rounded-lg border-2 focus-visible:outline-2 focus-visible:outline-brand-500", x.imageId === i.id ? "border-brand-600" : "border-transparent hover:border-slate-300")}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a private image from the database */}
                  <img src={`/api/link-campaigns/${campaignId}/media/${i.id}`} alt="" loading="lazy" className="size-12 rounded-md object-cover" />
                </button>
              ))}
              <label className="cursor-pointer rounded-[10px] border border-dashed border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 focus-within:outline-2 focus-within:outline-brand-500 hover:border-slate-400">
                {busy === "upload" ? "Uploading…" : "Upload image"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={!!busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            </div>
          </fieldset>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!!busy}>{busy === "save" ? "Saving…" : link ? "Save" : "Add link"}</Button></div>
      </form>
    </Popup>
  );
}
