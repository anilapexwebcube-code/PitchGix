"use server";
import { updateTag } from "next/cache";
import { audit, requireAdmin, requireUser } from "@/lib/auth";
import { run } from "@/lib/action";
import { cleanLogo, LOGO_MAX_BYTES } from "@/lib/look/logo";
import { LOOK_TAG, brandSchema, getLook, saveLogo, saveLook, saveThemeOf, themeIndex, themesSchema } from "@/lib/look/store";
import { saveSettings } from "@/lib/settings";
import type { ActionResult } from "@/components/forms";

/** The three themes, which one is the default, and whether people may pick (admins only). */
export async function saveThemes(input: unknown): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const v = themesSchema.parse(input);
    await saveLook(v);
    await audit(u.id, "look.themes", { fallback: v.themes[v.fallback].name, choose: v.choose });
    updateTag(LOOK_TAG);
    return "The themes are saved. Everyone sees them from their next page.";
  });
}

/** The platform's name and the menu's names (admins only). */
export async function saveBrand(input: unknown): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const v = brandSchema.parse(input);
    await saveSettings({ appName: v.appName });
    await saveLook({ labels: v.labels });
    await audit(u.id, "look.names", { appName: v.appName, renamed: Object.keys(v.labels).length });
    updateTag(LOOK_TAG);
    return "The names are saved.";
  });
}

export async function uploadLogo(f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const file = f.get("logo");
    if (!(file instanceof File) || !file.size) throw new Error("Pick a picture first.");
    if (file.size > LOGO_MAX_BYTES) throw new Error("The picture is over 800 KB. Pick a smaller one.");
    await saveLogo(await cleanLogo(Buffer.from(await file.arrayBuffer())));
    await audit(u.id, "look.logo");
    updateTag(LOOK_TAG);
    return "The logo is saved.";
  });
}

export async function removeLogo(): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    await saveLogo(null);
    await audit(u.id, "look.logo_removed");
    updateTag(LOOK_TAG);
    return "The PitchGix logo is back.";
  });
}

/** A person's own theme: only for themselves (the id comes from their session), only one of the three. null = follow the workspace. */
export async function pickTheme(input: unknown): Promise<ActionResult> {
  const u = await requireUser();
  return run(async () => {
    const theme = themeIndex.nullable().parse(input);
    if (theme !== null && !(await getLook()).choose) throw new Error("An admin has set one theme for everyone.");
    await saveThemeOf(u.id, theme);
  });
}
