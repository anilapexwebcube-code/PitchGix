import type { IconName } from "@/components/icons";
import type { ToolKey } from "@/lib/tools";

/** A picture of the real tool: public/help/<name>.webp, with its size in shots.json. */
export type Shot = { name: string; alt: string; caption: string };

/** In every text, **two stars** mark the name of a button, field or page exactly as the app shows it. */
export type GuideStep = { title: string; text: string; shot?: Shot };

export type Guide = {
  slug: string;
  title: string;
  /** One or two sentences, shown on the card and under the title. */
  summary: string;
  icon: IconName;
  /** The page the guide is about, for the "Open" button. */
  open: { href: string; label: string };
  /** Who can open it: a tool an admin gives to a team, admins only, anyone signed in, or any visitor. */
  access: { tool: ToolKey } | { any: readonly ToolKey[] } | "admin" | "signed-in" | "everyone";
  /** What to have ready before the first step. */
  need: string[];
  steps: GuideStep[];
  tips: string[];
  faq: { q: string; a: string }[];
  /** Slugs of guides to read next. */
  related: string[];
  /** Other words people search for. */
  keywords: string[];
};
