import { Suspense } from "react";
import { z } from "zod";
import { requireTool } from "@/lib/auth";
import { campaignChoices, listImages } from "@/lib/link-building/links";
import { PageHeader, PanelSkeleton, Stat, pct } from "@/components/ui";
import { LinkTabs } from "../tabs";
import { ImageGrid } from "./image-grid";

export const metadata = { title: "Link Building images" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Body({ searchParams }: Props) {
  const user = await requireTool("link_building");
  const campaign = z.uuid().safeParse((await searchParams).campaign).data ?? "";
  const [images, campaigns] = await Promise.all([listImages(user, campaign), campaignChoices(user)]);
  const good = images.filter((i) => !i.advice.length).length, noAlt = images.filter((i) => !i.alt).length, size = images.reduce((n, i) => n + i.size, 0) / 1024 / 1024;
  return (
    <>
      {images.length > 0 && (
        <section aria-label="Statistics" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Images" value={images.length.toLocaleString("en")} sub={`${size.toFixed(1)} MB in total`} />
          <Stat label="Used by links" value={images.filter((i) => i.links.length).length.toLocaleString("en")} sub="Attached to at least one link" />
          <Stat label="Without alt text" value={noAlt.toLocaleString("en")} sub={user.role === "admin" ? "Describe these images" : "Not described yet"} />
          <Stat label="Ready to use" value={pct(good, images.length)} ring={good / images.length} ringColor="green" sub={`${good} of ${images.length} have nothing to improve`} />
        </section>
      )}
      <ImageGrid images={images} campaigns={campaigns} campaign={campaign} admin={user.role === "admin"} />
    </>
  );
}

export default function ImagesPage(props: Props) {
  return (
    <>
      <PageHeader title="Images" description="The images of your Link Building campaigns, what to improve, and the links that use them." />
      <LinkTabs on="/link-building/links/images" />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body {...props} /></Suspense>
    </>
  );
}
