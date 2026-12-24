// The Help pages (/help): every guide by category. A guide's own text is in guides-*.ts.
import type { IconName } from "@/components/icons";
import { toolOf } from "@/lib/tools";
import start from "./guides-start";
import outreach from "./guides-outreach";
import google from "./guides-google";
import audits from "./guides-audits";
import type { SearchItem } from "./search";
import type { Guide } from "./types";

export type { Guide, GuideStep, Shot } from "./types";

const ALL: Guide[] = [...start, ...outreach, ...google, ...audits];
export const guideOf = (slug: string) => ALL.find((g) => g.slug === slug);

type CategoryDef = { id: string; title: string; text: string; icon: IconName; slugs: string[] };
const DEFS: CategoryDef[] = [
  { id: "getting-started", title: "Getting started", icon: "home", text: "Sign in safely, learn the menus and see what needs you today.",
    slugs: ["sign-in-and-security", "find-your-way", "dashboard", "browser-extension"] },
  { id: "outreach", title: "Email outreach", icon: "campaigns", text: "Connect a mailbox, bring in contacts, write a sequence and watch the results.",
    slugs: ["connect-a-mailbox", "import-contacts", "contacts-and-lists", "email-templates", "create-a-campaign", "track-a-campaign", "do-not-contact", "sales-dashboard"] },
  { id: "replies", title: "Replies and deals", icon: "inbox", text: "Answer people quickly, reuse good answers and follow each price to paid.",
    slugs: ["inbox-replies", "reply-desk", "ask-reply-desk", "deals-pipeline"] },
  { id: "businesses", title: "Businesses, reviews and posts", icon: "store", text: "Look after a client's Google Business Profile: reviews, requests and posts.",
    slugs: ["add-a-business", "connect-google-accounts", "review-inbox", "review-autopilot", "ask-for-reviews", "posts-calendar"] },
  { id: "audits", title: "Audits", icon: "audit", text: "Check a profile or a website, then share a report with the fixes.",
    slugs: ["business-profile-audit", "deep-audit", "site-audit", "audit-widget", "suspension-check"] },
  { id: "rankings", title: "Map rankings", icon: "pin", text: "See where a business shows on Google Maps, point by point, and repeat the scan.",
    slugs: ["map-rank-scan", "scheduled-scans"] },
  { id: "quick-tools", title: "Quick tools", icon: "sparkle", text: "Small jobs done in a minute: a review reply, a review link or a page's meta tags.",
    slugs: ["ai-review-replies", "review-link-qr", "meta-tags", "free-tools"] },
  { id: "admin", title: "Admin", icon: "settings", text: "For admins: people, tools per team, workspace settings, the look and the activity log.",
    slugs: ["team-and-access", "workspace-settings", "appearance", "activity-log"] },
];

export type Category = Omit<CategoryDef, "slugs"> & { guides: Guide[] };
export const CATEGORIES: Category[] = DEFS.map(({ slugs, ...c }) => ({
  ...c,
  guides: slugs.map((s) => {
    const g = guideOf(s);
    if (!g) throw new Error(`Help: no guide "${s}"`);
    return g;
  }),
}));

/** The guides in reading order: category by category. */
export const GUIDES: Guide[] = CATEGORIES.flatMap((c) => c.guides);
export const categoryOf = (slug: string) => CATEGORIES.find((c) => c.guides.some((g) => g.slug === slug))!;

/** The text without the ** marks around labels. */
export const plain = (text: string) => text.replace(/\*\*/g, "");

export const SEARCH_ITEMS: SearchItem[] = CATEGORIES.flatMap((c) => c.guides.map((g) => ({
  slug: g.slug, title: g.title, summary: plain(g.summary), icon: g.icon, category: c.title, steps: g.steps.length,
  words: plain([...g.keywords, ...g.steps.map((s) => s.title), ...g.faq.map((x) => x.q)].join(" ")),
})));

/** Who can open the guide's page, in words. */
export function accessText({ access }: Guide): string {
  if (access === "everyone") return "Free for everyone, no account needed";
  if (access === "signed-in") return "Anyone with an account";
  if (access === "admin") return "Admins only";
  if ("tool" in access) return `Teams with the ${toolOf(access.tool).label} tool`;
  const names = access.any.map((k) => toolOf(k).label);
  return names.length > 2 ? "Teams with any business tool" : `Teams with ${names.join(" or ")}`;
}
