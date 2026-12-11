// Column mapping for contact imports. Runs in the browser (preview) - no server imports.
// Knows the column names exported by the Contact Details Finder extension.

export type Mapping = {
  emailColumns: string[];      // in priority order
  emailMode: "first" | "all";  // first = one contact per row, all = every email in those columns
  firstName: string; lastName: string; fullName: string;
  domain: string; website: string; company: string; contactPage: string; phone: string; notes: string;
  keepOthersAsCustom: boolean;
  guessNames: boolean;
};

export type ImportRow = {
  email: string; firstName: string; lastName: string; domain: string; website: string; company: string;
  contactPage: string; phone: string; notes: string; custom: Record<string, string>;
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Email columns, best first. The finder's "Best email" is its own top pick.
const EMAIL_PRIORITY = [
  "best email", "guest post keyword matched emails", "email", "emails", "e mail", "email address", "work email",
  "other emails low confidence",
];
const FIELD_GUESS: Record<Exclude<keyof Mapping, "emailColumns" | "emailMode" | "keepOthersAsCustom" | "guessNames">, string[]> = {
  firstName: ["first name", "firstname", "first", "given name"],
  lastName: ["last name", "lastname", "surname", "family name"],
  fullName: ["name", "full name", "contact name", "author", "author name"],
  domain: ["domain", "site", "domain name"],
  website: ["website", "url", "site url", "homepage", "web"],
  company: ["company", "site name", "organization", "organisation", "brand", "blog name"],
  contactPage: ["contact page", "contact url"],
  phone: ["phone", "phones", "phone number", "mobile", "whatsapp"],
  notes: ["notes", "note", "comments"],
};

export function guessMapping(headers: string[]): Mapping {
  const byNorm = new Map(headers.map((h) => [norm(h), h]));
  const pick = (cands: string[]) => cands.map((c) => byNorm.get(c)).find(Boolean) || "";
  const emailColumns = EMAIL_PRIORITY.map((c) => byNorm.get(c)).filter((x): x is string => !!x && x !== byNorm.get("other emails low confidence"));
  const m: Mapping = {
    emailColumns, emailMode: "first", keepOthersAsCustom: false, guessNames: false,
    firstName: pick(FIELD_GUESS.firstName), lastName: pick(FIELD_GUESS.lastName), fullName: pick(FIELD_GUESS.fullName),
    domain: pick(FIELD_GUESS.domain), website: pick(FIELD_GUESS.website), company: pick(FIELD_GUESS.company),
    contactPage: pick(FIELD_GUESS.contactPage), phone: pick(FIELD_GUESS.phone), notes: pick(FIELD_GUESS.notes),
  };
  return m;
}

/** True when the file looks like a Contact Details Finder export. */
export const isFinderExport = (headers: string[]) => {
  const n = new Set(headers.map(norm));
  return n.has("domain") && (n.has("best email") || n.has("guest post keyword matched emails") || n.has("pages scanned") || n.has("contact form link"));
};

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
export const isEmail = (s: string) => s.length <= 254 && EMAIL_RE.test(s) && /\.[a-z]{2,}$/i.test(s);

export function extractEmails(cell: string): string[] {
  return (cell || "")
    .split(/[\s,;|]+/)
    .map((x) => x.replace(/^mailto:/i, "").replace(/^[<("']+|[>)"'.,;:]+$/g, "").trim().toLowerCase())
    .filter(isEmail);
}

export const cleanDomain = (s: string) =>
  (s || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#\s]/)[0];

const ROLE = new Set(["info", "contact", "admin", "hello", "support", "editor", "editors", "team", "office", "mail", "sales", "marketing", "press", "media", "news", "webmaster", "help", "enquiries", "inquiries", "billing", "noreply", "no-reply", "advertise", "ads", "partnerships", "guestpost", "submissions", "write", "pr"]);
/** john.smith@ -> John Smith. Role addresses (info@, editor@ …) give nothing. */
export function nameFromEmail(email: string): { first: string; last: string } {
  const local = email.split("@")[0].replace(/\+.*$/, "");
  if (ROLE.has(local.toLowerCase())) return { first: "", last: "" };
  const parts = local.split(/[._-]+/).filter((p) => /^[a-z]{2,}$/i.test(p));
  if (!parts.length || parts.length > 3) return { first: "", last: "" };
  const cap = (p: string) => p[0].toUpperCase() + p.slice(1).toLowerCase();
  return { first: cap(parts[0]), last: parts[1] ? cap(parts[parts.length - 1]) : "" };
}

export function mapRows(headers: string[], rows: Record<string, string>[], m: Mapping): { rows: ImportRow[]; noEmail: number; duplicates: number } {
  const used = new Set([...m.emailColumns, m.firstName, m.lastName, m.fullName, m.domain, m.website, m.company, m.contactPage, m.phone, m.notes].filter(Boolean));
  const others = m.keepOthersAsCustom ? headers.filter((h) => !used.has(h)) : [];
  const out: ImportRow[] = [];
  const seen = new Set<string>();
  let noEmail = 0, duplicates = 0;
  for (const r of rows) {
    const get = (col: string) => (col ? String(r[col] ?? "").trim() : "");
    const found: string[] = [];
    for (const col of m.emailColumns) {
      for (const e of extractEmails(get(col))) if (!found.includes(e)) found.push(e);
      if (m.emailMode === "first" && found.length) break;
    }
    const emails = m.emailMode === "first" ? found.slice(0, 1) : found;
    if (!emails.length) { noEmail++; continue; }
    let first = get(m.firstName), last = get(m.lastName);
    if (!first && m.fullName) {
      const parts = get(m.fullName).split(/\s+/).filter(Boolean);
      first = parts[0] || ""; last = last || (parts.length > 1 ? parts[parts.length - 1] : "");
    }
    const custom: Record<string, string> = {};
    for (const h of others) { const v = get(h); if (v) custom[h] = v.slice(0, 2000); }
    const domainCol = cleanDomain(get(m.domain) || get(m.website));
    for (const email of emails) {
      if (seen.has(email)) { duplicates++; continue; }
      seen.add(email);
      const guessed = m.guessNames && !first ? nameFromEmail(email) : { first: "", last: "" };
      const domain = domainCol || email.split("@")[1];
      const site = get(m.website);
      out.push({
        email, firstName: (first || guessed.first).slice(0, 100), lastName: (last || guessed.last).slice(0, 100),
        domain, website: site ? (/^https?:\/\//i.test(site) ? site : `https://${cleanDomain(site)}`) : (domain ? `https://${domain}` : ""),
        company: get(m.company).slice(0, 200), contactPage: get(m.contactPage).slice(0, 500),
        phone: get(m.phone).split(/[,;]/)[0]?.trim().slice(0, 60) || "", notes: get(m.notes).slice(0, 2000), custom,
      });
    }
  }
  return { rows: out, noEmail, duplicates };
}
