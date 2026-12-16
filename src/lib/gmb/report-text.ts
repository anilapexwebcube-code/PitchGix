// Pure text helpers shared by the web report, the PDF and the Word file. Safe on client and server.
import type { AuditSummary, CheckOutcome, ProfileEntry, StepResult } from "./types";
import type { PlaceDetails } from "./places";
import { GRADE, gainIfFixed, pillarLabel } from "./checks";

const ok = <T,>(r: StepResult<T> | undefined): T | null => (r?.ok ? r.data : null);

type SchemaAudit = { website: string; results: { website?: StepResult<{ schemaSameAs: string[] }> } };
type SchemaClient = { name: string; address: string; city: string };

function to24(h: number, m: number, ap: string) {
  let hh = h % 12;
  if (/pm/i.test(ap)) hh += 12;
  return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Google's "9:30 AM–8 PM" (or "Open 24 hours") as schema.org opening hours. */
export function openingHours(l: PlaceDetails | null) {
  if (!l || l.hours.length !== 7) return undefined;
  const out: { "@type": string; dayOfWeek: string; opens: string; closes: string }[] = [];
  for (const d of l.hours) {
    if (/open 24 hours/i.test(d.text)) { out.push({ "@type": "OpeningHoursSpecification", dayOfWeek: d.day, opens: "00:00", closes: "23:59" }); continue; }
    for (const part of d.text.split(",")) {
      const m = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\s*[–-]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(part);
      if (!m) continue;
      const closeAp = m[6];
      out.push({ "@type": "OpeningHoursSpecification", dayOfWeek: d.day, opens: to24(+m[1], +(m[2] ?? 0), m[3] ?? closeAp), closes: to24(+m[4], +(m[5] ?? 0), closeAp) });
    }
  }
  if (!out.length) return undefined;
  // one entry per distinct opening time, listing its days
  const groups = new Map<string, { "@type": string; dayOfWeek: string[]; opens: string; closes: string }>();
  for (const o of out) {
    const k = `${o.opens}-${o.closes}`;
    const g = groups.get(k);
    if (g) g.dayOfWeek.push(o.dayOfWeek);
    else groups.set(k, { "@type": "OpeningHoursSpecification", dayOfWeek: [o.dayOfWeek], opens: o.opens, closes: o.closes });
  }
  return [...groups.values()];
}

/** At most `max` characters, cut after a whole sentence (or else a whole word). */
export function shortText(t: string, max: number) {
  const s = t.trim().replace(/\s+/g, " ");
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const end = cut.lastIndexOf(". ");
  return end > max / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export function schemaFor(a: SchemaAudit, c: SchemaClient, p: ProfileEntry, l: PlaceDetails | null, mapsUrl: string): string {
  const site = ok(a.results.website);
  const address = p.address || c.address;
  const postcode = /\b(\d{6}|\d{5})\b/.exec(address)?.[1];
  const sameAs = [...new Set([mapsUrl, ...(site?.schemaSameAs ?? []).filter((u) => /^https?:\/\//.test(u))].filter(Boolean))];
  const hours = openingHours(l);
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: p.businessName || c.name,
    ...(p.description ? { description: shortText(p.description, 300) } : {}),
    ...(a.website ? { url: a.website } : {}),
    ...(p.phone ? { telephone: p.phone } : {}),
    ...(address ? { address: { "@type": "PostalAddress", streetAddress: address, ...(c.city ? { addressLocality: c.city } : {}), ...(postcode ? { postalCode: postcode } : {}), addressCountry: "IN" } } : {}),
    ...(l?.lat != null && l.lng != null ? { geo: { "@type": "GeoCoordinates", latitude: l.lat, longitude: l.lng } } : {}),
    ...(hours ? { openingHoursSpecification: hours } : {}),
    ...(mapsUrl ? { hasMap: mapsUrl } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
  // arrays of plain values (days, links) on one line, so the block stays short
  const json = JSON.stringify(data, null, 2).replace(/\[\n\s+((?:"[^"\n]*",?\n\s+)+)\]/g, (_m, inner: string) => `[${inner.trim().split(/,?\n\s+/).join(", ")}]`);
  return `<script type="application/ld+json">\n${json}\n</script>`;
}

export function headline(name: string, s: AuditSummary, failed: CheckOutcome[]): string {
  if (s.score == null) return `Not enough was measured to score ${name} yet.`;
  const scored = s.pillars.filter((x) => x.score != null);
  const best = [...scored].sort((x, y) => y.score! - x.score!)[0];
  const worst = [...scored].sort((x, y) => x.score! - y.score!)[0];
  const top = [...failed].sort((x, y) => gainIfFixed(s, y.key) - gainIfFixed(s, x.key))[0];
  const parts = [`${name} scores ${s.score} out of 100 (grade ${GRADE(s.score)}).`];
  if (best && worst && best.pillar !== worst.pillar) parts.push(`Strongest area: ${pillarLabel(best.pillar)} (${best.score}). Weakest: ${pillarLabel(worst.pillar)} (${worst.score}).`);
  if (top) {
    const g = gainIfFixed(s, top.key);
    parts.push(`The biggest single gain is "${top.label}"${g > 0 ? `, worth ${g} ${g === 1 ? "point" : "points"}` : ""}.`);
  }
  return parts.join(" ");
}

