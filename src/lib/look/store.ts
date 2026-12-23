// Where the look is kept: three rows in `settings` (look, look:logo, and look:user:<id> for a person's own pick).
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { LABEL_MAX, RENAMABLE_KEYS, type Labels } from "@/lib/menu";
import { SETTINGS_DEFAULTS } from "@/lib/settings";
import { BASES, DEFAULT_THEMES, FONTS, RADII, SIDEBARS, SPACINGS, STYLES, TEXT_SIZES, THEME_COUNT, isAccent, isSideColour, type Look } from "./theme";

export const LOOK_TAG = "look";
const KEY = "look", LOGO = "look:logo", mine = (userId: string) => `look:user:${userId}`;

const oneOf = <T extends object>(o: T) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]);
// one line, no control or direction-changing characters: a name must not be able to disguise itself
const plain = (max: number) => z.string().transform((s) => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim()).pipe(z.string().max(max));
// "" = made by the app. Themes saved before these existed have none, so a missing one is "" too
const sideColour = z.string().max(7).refine(isSideColour, "Type the side menu's colours like #1a73e8.").transform((s) => s.toLowerCase()).default("");
const lookSchema = z.strictObject({
  name: plain(24).pipe(z.string().min(1, "Give the theme a name.")),
  style: oneOf(STYLES), radius: oneOf(RADII), accent: z.string().max(12).refine(isAccent, "Pick a colour from the list, or one like #1a73e8.").transform((s) => s.toLowerCase()),
  base: oneOf(BASES), font: oneOf(FONTS), text: oneOf(TEXT_SIZES), spacing: oneOf(SPACINGS), sidebar: oneOf(SIDEBARS),
  sideBg: sideColour, sideText: sideColour, sideOn: sideColour,
});
const index = z.number().int().min(0).max(THEME_COUNT - 1);
export const themesSchema = z.strictObject({ themes: z.array(lookSchema).length(THEME_COUNT), fallback: index, choose: z.boolean() });
export const themeIndex = index;
export const brandSchema = z.strictObject({
  appName: plain(60).pipe(z.string().min(1, "The platform needs a name.")),
  labels: z.record(z.string().max(60), plain(LABEL_MAX)).transform((r): Labels => Object.fromEntries(Object.entries(r).filter(([k, v]) => RENAMABLE_KEYS.has(k) && v))),
});

export type Workspace = { themes: Look[]; fallback: number; choose: boolean; labels: Labels; appName: string; logo: string | null };
const DEFAULTS: Workspace = { themes: DEFAULT_THEMES, fallback: 0, choose: true, labels: {}, appName: SETTINGS_DEFAULTS.appName, logo: null };
type Stored = { themes?: unknown; fallback?: unknown; choose?: unknown; labels?: unknown };

async function read(): Promise<Workspace> {
  const rows = await db.select().from(t.settings).where(inArray(t.settings.key, [KEY, LOGO, "workspace"]));
  const of = (k: string) => (rows.find((r) => r.key === k)?.value ?? {}) as Record<string, unknown>;
  const v = of(KEY) as Stored, appName = of("workspace").appName, logo = of(LOGO).hash;
  // checked again on the way out: a row changed by hand can break nothing, a bad part falls back to the original
  const themes = DEFAULT_THEMES.map((d, i) => { const p = lookSchema.safeParse(Array.isArray(v.themes) ? v.themes[i] : null); return p.success ? p.data : d; });
  const labels = brandSchema.shape.labels.safeParse(v.labels ?? {}), fallback = index.safeParse(v.fallback);
  return {
    themes, fallback: fallback.success ? fallback.data : 0, choose: v.choose !== false, labels: labels.success ? labels.data : {},
    appName: typeof appName === "string" && appName ? appName : DEFAULTS.appName, logo: typeof logo === "string" && /^[0-9a-f]{16}$/.test(logo) ? logo : null,
  };
}

/** The workspace's look. Cached, so it is part of each page's first bytes and never flashes; saving clears it (updateTag). */
export async function getLook(): Promise<Workspace> {
  "use cache";
  cacheTag(LOOK_TAG);
  try {
    // a build without its database must not hang: it gets the original look, and the real one a minute later
    const w = await Promise.race([read(), new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), 5000))]);
    cacheLife({ stale: 300, revalidate: 300, expire: 86_400 });
    return w;
  } catch (e) {
    console.error("[look] using the original look:", (e as Error).message);
    cacheLife({ stale: 30, revalidate: 30, expire: 3600 });
    return DEFAULTS;
  }
}

const put = (key: string, value: object) =>
  db.insert(t.settings).values({ key, value }).onConflictDoUpdate({ target: t.settings.key, set: { value, updatedAt: new Date() } });

/** Changes some parts and keeps the rest, straight from the database rather than the cache. */
export async function saveLook(patch: Partial<Pick<Workspace, "themes" | "fallback" | "choose" | "labels">>) {
  const { themes, fallback, choose, labels } = await read();
  await put(KEY, { themes, fallback, choose, labels, ...patch });
}

/** A person's own pick, or null while they follow the workspace. */
export async function themeOf(userId: string): Promise<number | null> {
  const [r] = await db.select({ v: t.settings.value }).from(t.settings).where(eq(t.settings.key, mine(userId)));
  const p = index.safeParse((r?.v as { theme?: unknown } | undefined)?.theme);
  return p.success ? p.data : null;
}
export async function saveThemeOf(userId: string, theme: number | null) {
  if (theme === null) await db.delete(t.settings).where(eq(t.settings.key, mine(userId)));
  else await put(mine(userId), { theme });
}

export async function saveLogo(logo: { hash: string; png: string } | null) {
  if (logo) await put(LOGO, logo);
  else await db.delete(t.settings).where(eq(t.settings.key, LOGO));
}
export async function readLogo(): Promise<Buffer | null> {
  const [r] = await db.select({ v: t.settings.value }).from(t.settings).where(eq(t.settings.key, LOGO));
  const png = (r?.v as { png?: unknown } | undefined)?.png;
  return typeof png === "string" ? Buffer.from(png, "base64") : null;
}
