// The To, Cc and Bcc of an email written by hand: reading what was typed, and how the copies are kept with the email.
// Used in the browser and on the server, so it has no server-only imports.
import { isEmail } from "./import-map";

export type Person = { email: string; name: string };
/** The most people next to the first one in To, Cc and Bcc together: this is for one email to a person, a campaign is for many. */
export const MAX_COPIES = 10;

const bare = (s: string) => s.replace(/["<>,;\r\n]/g, " ").replace(/\s+/g, " ").trim();
/** `Ann Lee <ann@site.com>`, as it is written in a To field. */
export const personText = (p: Person) => (bare(p.name) ? `${bare(p.name)} <${p.email}>` : p.email);

/** Splits at commas, semicolons and line breaks, but not inside quotes or <...>. */
export function splitRecipients(text: string): string[] {
  const out = [""];
  let quoted = false, angle = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "<") angle = true;
    else if (ch === ">") angle = false;
    if (/[,;\r\n]/.test(ch) && !quoted && !angle) out.push("");
    else out[out.length - 1] += ch;
  }
  return out;
}

/** People from a typed line: "ann@site.com, Bob Roy <bob@site.com>". `bad` lists what is not an email address. */
export function parseRecipients(text: string): { people: Person[]; bad: string[] } {
  const people: Person[] = [], bad: string[] = [];
  const add = (email: string, name = "") => {
    const e = email.trim().toLowerCase();
    if (!isEmail(e)) bad.push(email.trim());
    else if (!people.some((p) => p.email === e)) people.push({ email: e, name: bare(name).slice(0, 120) });
  };
  for (const part of splitRecipients(text).map((x) => x.trim()).filter(Boolean)) {
    const m = /^(.*?)<([^<>]*)>$/.exec(part);
    if (m) add(m[2], m[1]);
    else if (/\s/.test(part) && part.split(/\s+/).every((w) => isEmail(w.toLowerCase()))) part.split(/\s+/).forEach((w) => add(w));
    else add(part);
  }
  return { people, bad };
}

/** "To: d@x.com · Cc: a@x.com, b@y.com · Bcc: c@z.com" (To: only the people after the first): kept in the email's "sent" event and shown in the conversation. */
export function copiesText(cc: string[], bcc: string[], also: string[] = []): string {
  return [also.length && `To: ${also.join(", ")}`, cc.length && `Cc: ${cc.join(", ")}`, bcc.length && `Bcc: ${bcc.join(", ")}`].filter(Boolean).join(" · ");
}

export function readCopies(text: string | null | undefined): { also: string[]; cc: string[]; bcc: string[] } {
  const of = (name: string) => new RegExp(`(?:^|· )${name}: ([^·]*)`).exec(text ?? "")?.[1].split(",").map((x) => x.trim()).filter(Boolean) ?? [];
  return { also: of("To"), cc: of("Cc"), bcc: of("Bcc") };
}

// ---------- the lines of the Compose window ----------

export const FIELDS = { to: "To", cc: "Cc", bcc: "Bcc" } as const;
export type Field = keyof typeof FIELDS;
export type Dragged = { field: Field; i: number };

/** What is in a line: the finished addresses, and what is still being typed after the last comma. */
export const toChips = (value: string) => {
  const parts = splitRecipients(value);
  return { typing: (parts.at(-1) ?? "").trimStart(), chips: parts.slice(0, -1).map((x) => x.trim()).filter(Boolean) };
};
export const joinChips = (chips: string[], rest = "") => chips.map((x) => `${x}, `).join("") + rest;
const emailOf = (chip: string) => parseRecipients(chip).people[0]?.email ?? chip.toLowerCase();

/** Puts an address into a line, before the chip at `at` or at the end, and takes it out of the line it came from. */
export function movePerson(v: Record<Field, string>, text: string, to: Field, at?: number, from?: Dragged): Record<Field, string> {
  const out = { ...v }, target = toChips(v[to]), same = from?.field === to;
  if (from && !same) { const src = toChips(v[from.field]); out[from.field] = joinChips(src.chips.filter((_, n) => n !== from.i), src.typing); }
  let place = at ?? target.chips.length;
  if (same) { target.chips.splice(from!.i, 1); if (place > from!.i) place--; }
  if (!target.chips.some((c) => emailOf(c) === emailOf(text))) target.chips.splice(place, 0, text);
  out[to] = joinChips(target.chips, target.typing);
  return out;
}
