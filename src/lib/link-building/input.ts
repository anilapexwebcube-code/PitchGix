// The shape of what the wizard sends. It only guards the shape and the sizes, so a half-finished draft can be saved;
// checkBusiness() and checkStrategy() decide what is complete enough to launch.
import { z } from "zod";
import { MAX_MONTHS, MONTH_DAYS, type Strategy } from "@/app/(app)/campaigns/new/strategy-data";
import type { BusinessSetup } from "@/app/(app)/campaigns/new/wizard-data";

const line = z.string().max(500), long = z.string().max(20_000), id = z.string().min(1).max(64);
const map = z.object({ poi: line, iframe: long });

const Business: z.ZodType<BusinessSetup> = z.object({
  name: line, slug: line, description: long, siteCategory: line, niche: line, gbpCategories: z.array(line).max(50), mapEmbed: long,
  contactName: line, phone: line, email: line, website: z.string().max(2_000), whatsapp: line, priceRange: line, rating: line, reviewCount: line,
  address: line, city: line, region: line, postcode: line, country: line, latitude: line, longitude: line,
  hours: z.array(z.object({ open: z.boolean(), from: z.string().max(5), to: z.string().max(5) })).length(7),
  logoUrl: z.string().max(2_000), videoUrl: z.string().max(2_000), galleryUrls: long, products: z.array(line).max(200),
  social: z.object({ facebook: line, instagram: line, x: line, linkedin: line, tiktok: line, youtube: line, pinterest: line }),
  citationMode: z.enum(["website", "custom"]), citationUrl: z.string().max(2_000), directionMaps: z.tuple([map, map]), schema: z.string().max(50_000), drivingDirection: long,
});

const words = z.array(z.string().trim().min(1).max(200)).max(100), percent = z.number().int().min(0).max(100);
const Target = z.object({
  url: z.string().max(2_000).nullable(), custom: z.boolean(), round: z.number().int().min(0).max(1_000_000),
  keywords: z.object({ primary: words, generic: words, branded: words, partial: words }),
  mix: z.object({ primary: percent, generic: percent, branded: percent, partial: percent }),
});
const StrategyShape: z.ZodType<Strategy> = z.object({
  name: z.string().max(120).nullable(),
  active: z.string().max(64),
  months: z.array(z.object({
    id, drip: z.number().int().min(0).max(MONTH_DAYS), target: Target,
    lines: z.array(z.object({ id, kind: z.enum(["citation", "niche", "city"]), quantity: z.number().int().min(1).max(10_000), delay: z.number().int().min(0).max(MONTH_DAYS - 1), page: id })).max(100),
  })).min(1).max(MAX_MONTHS),
  pages: z.array(z.object({ id, name: z.string().max(80), target: Target })).max(50),
  cityAnswer: z.object({ city: line, requested: z.boolean() }).nullable(),
}).superRefine((s, ctx) => {
  const pages = new Set(["main", ...s.pages.map((p) => p.id)]), lines = s.months.flatMap((m) => m.lines);
  if (pages.size !== s.pages.length + 1) ctx.addIssue({ code: "custom", message: "Two service pages have the same id.", path: ["pages"] });
  if (new Set(lines.map((l) => l.id)).size !== lines.length) ctx.addIssue({ code: "custom", message: "Two modules have the same id.", path: ["months"] });
  if (lines.some((l) => !pages.has(l.page))) ctx.addIssue({ code: "custom", message: "A module links to a page that does not exist.", path: ["months"] });
});

export const CampaignInput = z.object({
  business: Business, strategy: StrategyShape,
  /** uploaded images still in the form; others are removed. Leave out to keep them all. */
  media: z.array(z.uuid()).max(20).optional(),
});
export type CampaignInput = z.infer<typeof CampaignInput>;
/** An update names the revision it started from. */
export const CampaignUpdate = CampaignInput.extend({ revision: z.number().int().positive() });
