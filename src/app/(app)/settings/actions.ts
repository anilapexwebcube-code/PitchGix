"use server";
import { updateTag } from "next/cache";
import { z } from "zod";
import { audit, requireAdmin } from "@/lib/auth";
import { bool, int, run, str } from "@/lib/action";
import { encrypt } from "@/lib/crypto";
import { isValidTimezone } from "@/lib/schedule";
import { getSettings, saveSettings } from "@/lib/settings";
import { LOOK_TAG } from "@/lib/look/store";
import { checkKey } from "@/lib/ai";
import { addCredits } from "@/lib/link-building/store";
import type { ActionResult } from "@/components/forms";

export async function saveGeneral(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const v = z.object({
      appName: z.string().min(1, "App name is required").max(60),
      companyName: z.string().max(120),
      companyAddress: z.string().max(300),
      timezone: z.string().refine(isValidTimezone, "Unknown timezone"),
    }).parse({ appName: str(f, "appName"), companyName: str(f, "companyName"), companyAddress: str(f, "companyAddress"), timezone: str(f, "timezone") });
    await saveSettings(v);
    updateTag(LOOK_TAG); // the platform's name is part of the look
    await audit(u.id, "settings.general");
    return "Saved.";
  });
}

export async function saveTracking(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const base = str(f, "trackingBaseUrl").replace(/\/+$/, "");
    if (base && !/^https?:\/\/[^/\s]+$/i.test(base)) throw new Error("Tracking domain must look like https://track.yourdomain.com (no path).");
    const unsub = str(f, "unsubscribeHtml");
    if (!unsub.includes("{{unsubscribe_url}}")) throw new Error("The unsubscribe text must contain {{unsubscribe_url}}.");
    const v = {
      trackingBaseUrl: base,
      defaultTrackOpens: bool(f, "defaultTrackOpens"),
      defaultTrackClicks: bool(f, "defaultTrackClicks"),
      defaultIncludeUnsubscribe: bool(f, "defaultIncludeUnsubscribe"),
      addListUnsubscribeHeader: bool(f, "addListUnsubscribeHeader"),
      unsubscribeHtml: unsub,
      unsubscribeMode: z.enum(["auto", "link", "reply"]).parse(str(f, "unsubscribeMode") || "auto"),
      replyUnsubscribeHtml: str(f, "replyUnsubscribeHtml") || 'If you would rather not hear from me again, just reply "unsubscribe".',
      botWindowSeconds: z.number().int().min(0).max(600).parse(int(f, "botWindowSeconds", 20)),
      inboxSyncMinutes: z.number().int().min(1).max(120).parse(int(f, "inboxSyncMinutes", 5)),
    };
    await saveSettings(v);
    await audit(u.id, "settings.tracking");
    return "Saved.";
  });
}

export async function saveOAuth(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const which = str(f, "which");
    const id = str(f, "clientId");
    const secret = str(f, "clientSecret");
    if (which === "google") {
      await saveSettings({ googleClientId: id, ...(secret ? { googleClientSecretEnc: encrypt(secret) } : {}), ...(!id ? { googleClientSecretEnc: "" } : {}) });
    } else {
      const tenant = str(f, "tenant") || "common";
      if (!/^[a-zA-Z0-9.-]+$/.test(tenant)) throw new Error("Tenant must be common, organizations, consumers, a tenant id or a domain.");
      await saveSettings({ microsoftClientId: id, microsoftTenant: tenant, ...(secret ? { microsoftClientSecretEnc: encrypt(secret) } : {}), ...(!id ? { microsoftClientSecretEnc: "" } : {}) });
    }
    await audit(u.id, "settings.oauth", { which });
    return "Saved.";
  });
}

export async function saveAi(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    if (str(f, "remove") === "1") {
      await saveSettings({ openaiKeyEnc: "" });
      await audit(u.id, "settings.ai", { key: "removed" });
      return "OpenAI key removed. AI features are off.";
    }
    const key = str(f, "openaiKey");
    if (!key) throw new Error("Paste the OpenAI API key first.");
    if (!/^sk-[A-Za-z0-9_-]{20,}$/.test(key)) throw new Error("That does not look like an OpenAI API key (it starts with sk-).");
    await checkKey(key);
    await saveSettings({ openaiKeyEnc: encrypt(key) });
    await audit(u.id, "settings.ai", { key: "saved" });
    return "Key checked and saved. AI features are on.";
  });
}

export async function savePagespeed(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    if (str(f, "remove") === "1") {
      await saveSettings({ pagespeedKeyEnc: "" });
      await audit(u.id, "settings.pagespeed", { key: "removed" });
      return "Google API key removed. PageSpeed checks use Google's keyless limit.";
    }
    const key = str(f, "pagespeedKey");
    if (!key) throw new Error("Paste the Google API key first.");
    if (!/^AIza[0-9A-Za-z_-]{30,}$/.test(key)) throw new Error("That does not look like a Google API key (it starts with AIza).");
    await saveSettings({ pagespeedKeyEnc: encrypt(key) });
    await audit(u.id, "settings.pagespeed", { key: "saved" });
    return "Key saved. The next audit uses it for PageSpeed.";
  });
}

export async function saveGridCredits(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const n = Number(str(f, "gridMonthlyCredits"));
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000) throw new Error("Use a whole number from 0 to 1,000,000.");
    await saveSettings({ gridMonthlyCredits: n });
    await audit(u.id, "settings.gridCredits", { limit: n });
    return n ? `Saved. The team can use ${n.toLocaleString("en-IN")} grid credits a month.` : "Saved. Grid scans have no monthly limit.";
  });
}

export async function saveLinkRates(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const whole = (k: string, label: string, max: number) => {
      const n = Number(str(f, k) || NaN);
      if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(`${label}: use a whole number from 0 to ${max.toLocaleString("en-IN")}.`);
      return n;
    };
    const of = (kind: string, label: string) => ({ credits: whole(`${kind}Credits`, `${label} credits`, 10_000), limit: whole(`${kind}Limit`, `${label} limit`, 1_000) });
    const linkRates = { citation: of("citation", "Citations"), niche: of("niche", "Niche Blog"), city: of("city", "City Blog") };
    const names = str(f, "linkCities").split(/[\n,]+/).map((x) => x.trim().slice(0, 100)).filter(Boolean);
    const linkCities = names.filter((x, i) => names.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i).slice(0, 2_000);
    await saveSettings({ linkRates, linkCities });
    await audit(u.id, "settings.linkBuilding", { linkRates, cities: linkCities.length });
    return "Saved. Drafts and new campaigns use the new values. Launched campaigns keep the rates they started with.";
  });
}

export async function changeLinkCredits(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const n = Number(str(f, "amount"));
    if (!Number.isInteger(n) || !n || Math.abs(n) > 1_000_000) throw new Error("Use a whole number, such as 500 or -100.");
    return `Saved. The team now has ${(await addCredits(u, n)).toLocaleString("en-IN")} credits.`;
  });
}

export async function saveSecurity(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAdmin();
  return run(async () => {
    const require2fa = bool(f, "require2fa");
    // you can only require it once you use it yourself, so an admin never locks the team into a setup they have not tried
    if (require2fa && !u.totpEnabled) throw new Error("Turn on two-step sign-in for your own account first (Account security).");
    const before = (await getSettings()).require2fa;
    await saveSettings({ require2fa });
    if (before !== require2fa) await audit(u.id, require2fa ? "settings.require-2fa-on" : "settings.require-2fa-off");
    return "Saved.";
  });
}
