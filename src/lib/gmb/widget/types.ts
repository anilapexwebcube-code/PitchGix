// The audit widget: what both the settings page and the public form need (safe in the browser).

export const MAX_WIDGET_KEYWORDS = 3;
export const MAX_DAILY_LIMIT = 200;

/** What the public form shows; every text falls back to a default when the owner leaves it empty. */
export type WidgetLook = {
  brandName: string; brandColor: string; logoUrl: string;
  heading: string; intro: string; buttonText: string; thanksText: string;
  askPhone: boolean; mode: "instant" | "review";
};

export const DEFAULT_TEXT = {
  heading: "Free Google Business Profile audit",
  intro: "See how your business shows on Google Maps: your profile, reviews, website, speed and where you rank. It takes about a minute.",
  buttonText: "Get my free audit",
  thanksText: "Thank you! We are checking your business now and will send you the report shortly.",
} as const;

export const lookText = (l: WidgetLook) => ({
  heading: l.heading.trim() || DEFAULT_TEXT.heading,
  intro: l.intro.trim() || DEFAULT_TEXT.intro,
  buttonText: l.buttonText.trim() || DEFAULT_TEXT.buttonText,
  thanksText: l.thanksText.trim() || DEFAULT_TEXT.thanksText,
});

export const HEX = /^#[0-9a-f]{6}$/i;
export const safeColor = (c: string) => (HEX.test(c) ? c : "#006cd9");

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

/** The code the owner pastes into a page: one frame and a few lines that let it size itself. */
export function embedCode(origin: string, key: string): string {
  const src = `${origin}/embed/audit/${key}`;
  return [
    `<iframe id="pgx-audit-${key}" src="${src}" title="Free Google Business Profile audit" loading="lazy"`,
    `  style="width:100%;max-width:720px;height:640px;border:0;display:block;margin:0 auto" allow="clipboard-write"></iframe>`,
    `<script>`,
    `  window.addEventListener("message", function (e) {`,
    `    if (e.origin !== "${origin}" || !e.data || e.data.type !== "pgx-audit-height" || e.data.key !== "${key}") return;`,
    `    var f = document.getElementById("pgx-audit-${key}");`,
    `    if (f) f.style.height = Math.min(Math.max(e.data.height, 320), 4000) + "px";`,
    `  });`,
    `</script>`,
  ].join("\n");
}

/** Throwaway inboxes: a request from one is refused, since nobody would read the report there. */
const THROWAWAY = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "sharklasers.com", "10minutemail.com", "10minutemail.net", "tempmail.com", "temp-mail.org",
  "tempmailo.com", "throwawaymail.com", "yopmail.com", "yopmail.net", "getnada.com", "nada.email", "trashmail.com", "trashmail.de", "dispostable.com",
  "maildrop.cc", "mintemail.com", "mohmal.com", "emailondeck.com", "fakeinbox.com", "spamgourmet.com", "mailnesia.com", "tempr.email", "discard.email",
  "moakt.com", "burnermail.io", "inboxkitten.com", "mailpoof.com", "tmail.ws", "tmpmail.org", "tmpmail.net", "1secmail.com", "1secmail.org", "1secmail.net",
  "emailfake.com", "fakemail.net", "mail.tm", "mailcatch.com", "spambox.us", "getairmail.com", "dropmail.me", "linshiyouxiang.net", "33mail.com",
]);
export const isThrowawayEmail = (email: string) => THROWAWAY.has(email.split("@")[1]?.toLowerCase() ?? "");
