// Template rendering: {{variable}}, {{variable|fallback}} and spintax {option one|option two}.
// Shared by the editor preview (browser) and the worker, so it has no server-only imports.

export type TemplateContact = {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  domain?: string | null;
  website?: string | null;
  company?: string | null;
  contactPage?: string | null;
  phone?: string | null;
  custom?: Record<string, string> | null;
};
export type TemplateSender = { name?: string | null; email?: string | null };

export const BUILTIN_VARIABLES: { key: string; label: string; sample: string }[] = [
  { key: "first_name", label: "First name", sample: "Rahul" },
  { key: "last_name", label: "Last name", sample: "Sharma" },
  { key: "full_name", label: "Full name", sample: "Rahul Sharma" },
  { key: "email", label: "Email", sample: "editor@example.com" },
  { key: "domain", label: "Domain", sample: "example.com" },
  { key: "website", label: "Website", sample: "https://example.com" },
  { key: "company", label: "Company / site name", sample: "Example Blog" },
  { key: "contact_page", label: "Contact page", sample: "https://example.com/contact" },
  { key: "phone", label: "Phone", sample: "+91 98765 43210" },
  { key: "sender_name", label: "Your name", sample: "Aman" },
  { key: "sender_first_name", label: "Your first name", sample: "Aman" },
  { key: "sender_email", label: "Your email", sample: "aman@yourdomain.com" },
];

export const normKey = (k: string) => k.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

export function variableValues(c: TemplateContact, s: TemplateSender): Record<string, string> {
  const first = (c.firstName || "").trim();
  const last = (c.lastName || "").trim();
  const senderName = (s.name || "").trim();
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(c.custom || {})) out[normKey(k)] = String(v ?? "").trim();
  Object.assign(out, {
    first_name: first,
    last_name: last,
    full_name: [first, last].filter(Boolean).join(" "),
    email: c.email || "",
    domain: (c.domain || "").trim(),
    website: (c.website || "").trim(),
    company: (c.company || "").trim(),
    contact_page: (c.contactPage || "").trim(),
    phone: (c.phone || "").trim(),
    sender_name: senderName,
    sender_first_name: senderName.split(/\s+/)[0] || "",
    sender_email: (s.email || "").trim(),
  });
  return out;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Deterministic choice so the preview shows the same spin the contact will get.
function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const VAR_RE = /\{\{\s*([a-zA-Z0-9_.\- ]+?)\s*(?:\|\s*([^}]*?)\s*)?\}\}/g;

export type RenderResult = { text: string; missing: string[] };

/**
 * Renders one template string. `html` escapes variable values for an HTML body.
 * Variables without a value and without a fallback are reported in `missing`.
 */
export function render(tpl: string, values: Record<string, string>, opts: { html: boolean; seed: string; missingMark?: (key: string) => string }): RenderResult {
  const missing = new Set<string>();
  // 1. protect {{...}} from the spintax pass
  const vars: string[] = [];
  let s = tpl.replace(VAR_RE, (m) => { vars.push(m); return `\u0000${vars.length - 1}\u0000`; });
  // 2. spintax, innermost first
  const rnd = seeded(opts.seed);
  const SPIN = /\{([^{}\u0000]*\|[^{}\u0000]*)\}/;
  for (let guard = 0; guard < 500 && SPIN.test(s); guard++) {
    s = s.replace(SPIN, (_m, body: string) => {
      const parts = body.split("|");
      return parts[Math.floor(rnd() * parts.length)] ?? "";
    });
  }
  // 3. variables
  s = s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => {
    const raw = vars[Number(i)];
    VAR_RE.lastIndex = 0;
    const mm = VAR_RE.exec(raw);
    if (!mm) return raw;
    const key = normKey(mm[1].replace(/^custom\./i, ""));
    const fallback = mm[2];
    let v = values[key] ?? "";
    if (!v) {
      if (fallback !== undefined) v = fallback;
      else { missing.add(key); if (opts.missingMark) v = opts.missingMark(key); }
    }
    return opts.html ? escapeHtml(v) : v;
  });
  return { text: s, missing: [...missing] };
}

export function htmlToText(html: string): string {
  let s = html
    .replace(/\r?\n/g, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<a\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const text = label.replace(/<[^>]+>/g, "").trim();
      return text && text !== href ? `${text} (${href})` : href;
    })
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  s = s.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n");
  return s.replace(/\n{3,}/g, "\n\n").trim();
}
