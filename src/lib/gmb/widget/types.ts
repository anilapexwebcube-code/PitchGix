// The audit widget: what both the settings page and the public form need (safe in the browser).

export const MAX_WIDGET_KEYWORDS = 3;
export const MAX_WIDGET_RIVALS = 3;
export const MAX_DAILY_LIMIT = 500;
export const MAX_AUTO_DAILY = 100;
/** the full audit's map: 7 × 7 = 49 points around the business */
export const FULL_GRID_SIZE = 7;
/** the same business audited again within this time reuses the first report */
export const REUSE_DAYS = 7;

export type WidgetMode = "free" | "manual" | "auto";
export const MODES: { id: WidgetMode; label: string; text: string }[] = [
  { id: "free", label: "Send the free report", text: "Every request gets the free report at once: profile, website, speed, AI readiness and the rank at their own address. You can run the full audit for anyone later." },
  { id: "manual", label: "Ask me first", text: "Each request waits in your list. Approve it to run the full audit, or reject it." },
  { id: "auto", label: "Run automatically", text: "The full audit starts on its own, up to the number of automatic audits a day you set. The rest wait for you. If your grid credits run out, people get the free report instead." },
];

/** The service area options: the spacing between the 49 points of the full audit's map. */
export const AREAS = {
  km: [
    { label: "Nearby", sub: "about 5 km across", km: 0.8 },
    { label: "Local", sub: "about 10 km across", km: 1.6 },
    { label: "Citywide", sub: "about 14 km across", km: 2.4 },
    { label: "Wide", sub: "about 24 km across", km: 4 },
  ],
  mi: [
    { label: "Nearby", sub: "about 3 mi across", km: 0.805 },
    { label: "Local", sub: "about 6 mi across", km: 1.609 },
    { label: "Citywide", sub: "about 9 mi across", km: 2.414 },
    { label: "Wide", sub: "about 15 mi across", km: 4.023 },
  ],
} as const;
export const areaLabel = (unit: "km" | "mi", km: number) => AREAS[unit].find((a) => Math.abs(a.km - km) < 0.01)?.label ?? "Local";

/** The goals the full audit's fix plan can lead with (the deep audit's own goals). */
export const WIDGET_GOALS = [
  { id: "basics", label: "General health check" },
  { id: "calls", label: "More calls" },
  { id: "visibility", label: "Show up in more areas" },
  { id: "beat", label: "Beat a competitor" },
] as const;
export type WidgetGoal = (typeof WIDGET_GOALS)[number]["id"];

/** A competitor the visitor picked, as Google Maps showed it near them. */
export type WidgetRival = {
  name: string; placeId: string; cid: string; address: string; category: string;
  rating: number | null; reviews: number | null; photo?: string;
};

/** What the visitor asked for, besides the business. */
export type WidgetOptions = {
  keywords: string[];
  unit: "km" | "mi";
  spacingKm: number;
  competitors: WidgetRival[];
  /** place id of the competitor marked "the one to beat" */
  beat: string | null;
  goal: WidgetGoal;
  notes: string;
};

/** Where a request stands. "ready" shows as "Ready to send" on a form that waits for the owner to send. */
export type LeadStage = "pending" | "queued" | "rejected" | "running" | "ready" | "delivered" | "failed" | "blocked";
export const STAGES: Record<LeadStage | "toSend", { label: string; tone: "blue" | "amber" | "gray" | "green" | "red" | "violet"; hint: string }> = {
  pending: { label: "Waiting for you", tone: "amber", hint: "Approve to run the full audit, send them the free report, or reject it. No grid credits have been used." },
  queued: { label: "No credits left", tone: "red", hint: "The form tried to run the full audit, but there were not enough grid credits. Add credits, then approve it." },
  rejected: { label: "Rejected", tone: "gray", hint: "You chose not to run this one. Approve it if you change your mind." },
  running: { label: "Audit running", tone: "blue", hint: "The report is emailed to them when it finishes." },
  ready: { label: "Audit ready", tone: "green", hint: "Finished. The report goes out on its own. If it has not gone after a few minutes, press Send the report." },
  toSend: { label: "Ready to send", tone: "violet", hint: "Finished. This form waits for you to send each report, so press Send the report." },
  delivered: { label: "Report sent", tone: "green", hint: "The report was emailed to them." },
  failed: { label: "Audit failed", tone: "red", hint: "The run did not complete. Approve it again to retry." },
  blocked: { label: "Spam", tone: "gray", hint: "A throwaway email address or the bot trap. It cannot be run." },
};
export const REASONS: Record<string, string> = {
  cap: "The form reached its requests a day, so this was not run automatically.",
  burst: "Several requests came from the same place in a short time, so this was not run automatically.",
  auto_cap: "The form reached its automatic audits a day, so this one waits for you.",
  no_credits: "There were not enough credits for the audit.",
  sent_free: "There were not enough credits for the full audit, so the free report went out instead.",
  reused: "The same business was audited in the last 7 days, so that report was used again at no cost.",
  throwaway: "A throwaway email address.",
  bot: "Caught by the bot trap.",
};

/** What the public form needs to draw itself. */
export type WidgetLook = { brandName: string; brandColor: string; logoUrl: string; mode: WidgetMode };

/** The cost lines under the limits in the settings. */
export function costText(mode: WidgetMode, daily: number, autoMax: number): { perAudit: string; perDay: string } {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (mode === "free") return { perAudit: "Each free report uses no grid credits.", perDay: `Up to ${plural(daily, "free report")} a day, using no credits.` };
  const each = `Each full audit maps 49 points for every search the visitor picks, so it uses 49 to 147 grid credits.`;
  if (mode === "manual") return { perAudit: each, perDay: `Nothing is used until you press Approve.` };
  const n = Math.min(autoMax, daily);
  return {
    perAudit: each,
    perDay: n === 0
      ? "Automatic audits are set to 0, so every request waits for you and nothing is used on its own."
      : `Up to ${plural(n, "full audit")} a day start on their own. Requests past that wait for you. Without enough grid credits, people get the free report instead.`,
  };
}

export const HEX = /^#[0-9a-f]{6}$/i;
export const safeColor = (c: string) => (HEX.test(c) ? c : "#7c3aed");

/** Readable text on the brand colour: white unless the colour is light. */
export function onColor(hex: string): string {
  const c = safeColor(hex).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#0f172a" : "#ffffff";
}

/** "https://agency.com/page" → "https://agency.com"; null when it is not a website address. */
export function siteOrigin(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || u.username || u.password) return null;
    return u.origin;
  } catch { return null; }
}

/** The form on its own page, to share in an email, a post or a message. */
export const formLink = (origin: string, key: string) => `${origin}/embed/audit/${key}`;

/** The code the owner pastes into a page: one frame and a few lines that let it size itself. */
export function embedCode(origin: string, key: string): string {
  const src = `${origin}/embed/audit/${key}`;
  return [
    `<iframe id="pgx-audit-${key}" src="${src}" title="Free Google Business Profile audit" loading="lazy"`,
    `  style="width:100%;max-width:720px;min-height:420px;height:640px;border:0;display:block;margin:0 auto"></iframe>`,
    `<script>`,
    `  window.addEventListener("message", function (e) {`,
    `    if (e.origin !== "${origin}" || !e.data || e.data.type !== "pgx-audit-height" || e.data.key !== "${key}") return;`,
    `    var f = document.getElementById("pgx-audit-${key}");`,
    `    if (f) f.style.height = Math.min(Math.max(e.data.height, 420), 4000) + "px";`,
    `  });`,
    `</script>`,
  ].join("\n");
}

/** Throwaway inboxes: a request from one is saved as spam, since nobody would read the report there. */
const THROWAWAY = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "sharklasers.com", "10minutemail.com", "10minutemail.net", "tempmail.com", "temp-mail.org",
  "tempmailo.com", "throwawaymail.com", "yopmail.com", "yopmail.net", "getnada.com", "nada.email", "trashmail.com", "trashmail.de", "dispostable.com",
  "maildrop.cc", "mintemail.com", "mohmal.com", "emailondeck.com", "fakeinbox.com", "spamgourmet.com", "mailnesia.com", "tempr.email", "discard.email",
  "moakt.com", "burnermail.io", "inboxkitten.com", "mailpoof.com", "tmail.ws", "tmpmail.org", "tmpmail.net", "1secmail.com", "1secmail.org", "1secmail.net",
  "emailfake.com", "fakemail.net", "mail.tm", "mailcatch.com", "spambox.us", "getairmail.com", "dropmail.me", "linshiyouxiang.net", "33mail.com",
]);
export const isThrowawayEmail = (email: string) => THROWAWAY.has(email.split("@")[1]?.toLowerCase() ?? "");
