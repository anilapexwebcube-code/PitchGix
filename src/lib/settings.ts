// Workspace settings - one JSON row per key, all editable from the Settings page.
import { eq } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import type { LinkRates } from "@/db/schema";
import { DEFAULT_PLAN, fullPlan, type CreditPlan } from "@/lib/link-building/credit-plan";

export type WorkspaceSettings = {
  appName: string;
  companyName: string;
  companyAddress: string;          // footer address (CAN-SPAM needs a postal address in commercial email)
  trackingBaseUrl: string;         // e.g. https://track.yourdomain.com - empty = APP_URL
  timezone: string;
  defaultTrackOpens: boolean;
  defaultTrackClicks: boolean;
  defaultIncludeUnsubscribe: boolean;
  unsubscribeHtml: string;         // {{unsubscribe_url}} is replaced with the link
  addListUnsubscribeHeader: boolean;
  /** link = unsubscribe page (needs a public address); reply = "reply unsubscribe" + mailto header; auto = link when public, else reply */
  unsubscribeMode: "auto" | "link" | "reply";
  replyUnsubscribeHtml: string;
  botWindowSeconds: number;        // opens / clicks this soon after sending are marked "possible bot"
  inboxSyncMinutes: number;
  googleClientId: string;
  googleClientSecretEnc: string;
  microsoftClientId: string;
  microsoftClientSecretEnc: string;
  microsoftTenant: string;
  /** every user must use two-step sign-in (authenticator app) */
  require2fa: boolean;
  /** OpenAI API key for the Reply Desk AI features (encrypted); empty = AI off */
  openaiKeyEnc: string;
  /** optional Google API key for PageSpeed Insights (encrypted); empty = Google's keyless limit */
  pagespeedKeyEnc: string;
  /** map rank grid scan: credits a month for the workspace's own account, which admins without a team use (1 credit = 1 point for 1 keyword); 0 = no limit */
  gridMonthlyCredits: number;
  /** Link Building: links a month and credits per link of each module, and the cities City Blog can post in */
  linkRates: LinkRates;
  linkCities: string[];
  /** the Credits page: packages, packs, prices and what teams get for free */
  linkCreditPlan: CreditPlan;
  /** Stripe's secret key, for paying for credits (encrypted); empty = no payments, users ask an admin for credits */
  stripeKeyEnc: string;
  stripeMode: "" | "test" | "live";
  /** signs the messages Stripe sends to /api/stripe/hook (encrypted); empty = none are accepted, and payments are only asked about every few minutes */
  stripeHookEnc: string;
};

export const SETTINGS_DEFAULTS: WorkspaceSettings = {
  appName: "PitchGix",
  companyName: "",
  companyAddress: "30 N Gould St, STE R, Sheridan, WY 82801, USA",
  trackingBaseUrl: "",
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  defaultTrackOpens: true,
  defaultTrackClicks: true,
  defaultIncludeUnsubscribe: true,
  unsubscribeHtml: 'If you would rather not hear from me again, <a href="{{unsubscribe_url}}">unsubscribe here</a>.',
  addListUnsubscribeHeader: true,
  unsubscribeMode: "auto",
  replyUnsubscribeHtml: 'If you would rather not hear from me again, just reply "unsubscribe".',
  botWindowSeconds: 20,
  inboxSyncMinutes: 5,
  googleClientId: "",
  googleClientSecretEnc: "",
  microsoftClientId: "",
  microsoftClientSecretEnc: "",
  microsoftTenant: "common",
  require2fa: false,
  openaiKeyEnc: "",
  pagespeedKeyEnc: "",
  gridMonthlyCredits: 5000,
  linkRates: { citation: { limit: 50, credits: 1 }, niche: { limit: 50, credits: 1 }, city: { limit: 50, credits: 1 } },
  linkCities: [],
  linkCreditPlan: DEFAULT_PLAN,
  stripeKeyEnc: "",
  stripeMode: "",
  stripeHookEnc: "",
};

const KEY = "workspace";

/** `from`: the open transaction of a caller that has one. */
export async function getSettings(from: Executor = db): Promise<WorkspaceSettings> {
  const row = await from.query.settings.findFirst({ where: eq(t.settings.key, KEY) });
  const saved = (row?.value as Partial<WorkspaceSettings>) || {};
  return { ...SETTINGS_DEFAULTS, ...saved, linkCreditPlan: fullPlan(saved.linkCreditPlan) };
}

export async function saveSettings(patch: Partial<WorkspaceSettings>) {
  const next = { ...(await getSettings()), ...patch };
  await db.insert(t.settings).values({ key: KEY, value: next })
    .onConflictDoUpdate({ target: t.settings.key, set: { value: next, updatedAt: new Date() } });
  return next;
}
