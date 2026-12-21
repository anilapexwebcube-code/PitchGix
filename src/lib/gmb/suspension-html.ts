import "server-only";
// The suspension check as one printable HTML document, for headless Chrome to turn into the PDF.
// Light colours only, system fonts, no scripts and no outside pictures. Every value is escaped.
import {
  AREA_LABEL, AREA_ORDER, COUNT_LABEL, LEVEL_LABEL, SOFT_HARD, STATE_NOTE, VERDICT_LABEL, sourceNote,
  type CheckResult, type Level, type SuspensionReport, type Verdict,
} from "./suspension";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** "dominos.co.in" for a long tracking link */
export const siteName = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? esc(u) : "");

const LEVEL_INK: Record<Level, string> = { low: "#047857", moderate: "#b45309", high: "#c2410c", severe: "#b91c1c" };
const VERDICT_STYLE: Record<Verdict, string> = {
  risk: "background:#fef2f2;border-color:#fecaca;color:#b91c1c",
  warn: "background:#fffbeb;border-color:#fde68a;color:#92400e",
  info: "background:#f0f9ff;border-color:#bae6fd;color:#0369a1",
  unknown: "background:#f8fafc;border-color:#e2e8f0;color:#475569",
  pass: "background:#ecfdf5;border-color:#a7f3d0;color:#047857",
};

const CSS = `
*{box-sizing:border-box}
body{margin:0;font-family:"Segoe UI",Roboto,Arial,Helvetica,sans-serif;color:#0f172a;font-size:12.5px;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact}
a{color:#0b5cd5;text-decoration:none}
h1{font-size:22px;margin:0;letter-spacing:-.01em}
h2{font-size:16px;margin:22px 0 8px;break-after:avoid}
h3{font-size:11px;margin:0;padding:6px 12px;text-transform:uppercase;letter-spacing:.08em;color:#64748b;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px 8px 0 0}
p{margin:0}
.brand{font-size:11px;font-weight:600;color:#0b5cd5;letter-spacing:.04em;text-transform:uppercase}
.muted{color:#64748b}
.card{border:1px solid #e2e8f0;border-radius:12px;overflow:hidden}
.top{display:flex;gap:22px;align-items:center;padding:18px}
.gauge{position:relative;width:132px;height:132px;flex:none}
.gauge svg{width:100%;height:100%;transform:rotate(-225deg)}
.gauge .num{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.gauge b{font-size:36px;line-height:1;font-family:Consolas,"Courier New",monospace}
.gauge small{font-size:9px;text-transform:uppercase;letter-spacing:.08em;color:#64748b;margin-top:4px}
.level{display:inline-block;font-weight:700;font-size:11px;border-radius:999px;padding:2px 9px;border:1px solid currentColor}
.headline{font-size:18px;font-weight:700;margin:6px 0 4px;line-height:1.3}
.chips{margin-top:10px;display:flex;flex-wrap:wrap;gap:6px}
.chip{border:1px solid;border-radius:999px;padding:1px 9px;font-size:11px;font-weight:600;white-space:nowrap}
.biz{border-top:1px solid #e2e8f0;padding:12px 18px;display:flex;justify-content:space-between;gap:12px}
.biz a{white-space:nowrap}
.note{margin-top:14px;border:1px solid;border-radius:12px;padding:10px 14px}
.check{padding:10px 12px;border:1px solid #e2e8f0;border-top:0;break-inside:avoid;display:flex;gap:12px}
.first{break-inside:avoid}
.check .chip{flex:none;width:86px;text-align:center;align-self:flex-start;margin-top:1px}
.check .t{font-weight:600}
.check .d{margin-top:4px;color:#334155}
.check ul{margin:3px 0 0;padding-left:16px}
.basis{margin-top:5px;font-size:11px;color:#475569}
.tag{font-size:9px;font-weight:700;text-transform:uppercase;border-radius:3px;padding:0 4px;margin-right:4px}
.limits{margin-top:4px;font-size:11px;color:#64748b}
.area{margin-bottom:12px}
.grid{display:grid;grid-template-columns:1.2fr 1fr;gap:16px}
.steps{margin:0;padding-left:20px}
.steps li{margin-bottom:9px;break-inside:avoid}
.box{border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-bottom:10px;break-inside:avoid}
.box ul,.box ol{margin:5px 0 0;padding-left:18px}
.foot{margin-top:18px;font-size:10.5px;color:#64748b}
`;

function gauge(score: number, level: Level) {
  const r = 52, c = 2 * Math.PI * r * 0.75;
  const fill = score > 0
    ? `<circle cx="64" cy="64" r="${r}" fill="none" stroke-width="11" stroke-linecap="round" stroke="${LEVEL_INK[level]}" stroke-dasharray="${c} 999" stroke-dashoffset="${c * (1 - score / 100)}"/>`
    : "";
  return `<div class="gauge"><svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="${r}" fill="none" stroke-width="11" stroke-linecap="round" stroke="#e2e8f0" stroke-dasharray="${c} 999"/>${fill}</svg>`
    + `<div class="num"><b>${score}</b><small>risk / 100</small></div></div>`;
}

function check(c: CheckResult) {
  const act = (c.verdict === "risk" || c.verdict === "warn" || c.verdict === "info") && c.fix.length > 0;
  const basis = c.basis.map((b) => {
    const tag = b.kind === "google" ? `<span class="tag" style="background:#eff6ff;color:#0b5cd5">Google</span>` : `<span class="tag" style="background:#f5f3ff;color:#6d28d9">Industry</span>`;
    const url = safeUrl(b.url);
    return `${tag}${url ? `<a href="${url}">${esc(b.label)}</a>` : esc(b.label)}`;
  }).join(" &nbsp;·&nbsp; ");
  return `<div class="check"><span class="chip" style="${VERDICT_STYLE[c.verdict]}">${esc(VERDICT_LABEL[c.verdict])}</span><div>`
    + `<p class="t">${esc(c.title)}</p><p>${esc(c.found)}</p>`
    + `<p class="d"><b>Google’s rule:</b> ${esc(c.rule)}</p>`
    + (act ? `<div class="d"><b>What to do</b><ul>${c.fix.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>` : "")
    + (basis ? `<p class="basis"><b>Based on:</b> ${basis}</p>` : "")
    + `<p class="limits"><b>What this can’t see:</b> ${esc(c.limits)}</p>`
    + `</div></div>`;
}

function recovery(r: SuspensionReport) {
  const x = r.recovery;
  const steps = x.steps.map((s) => `<li><b>${esc(s.title)}</b><br>${esc(s.text)}${s.url && safeUrl(s.url) ? ` <a href="${safeUrl(s.url)}">Google’s page</a>` : ""}</li>`).join("");
  return `<h2>${x.urgent ? "Fix and appeal plan" : "If this profile is ever suspended"}</h2>`
    + `<div class="grid"><div><p class="muted" style="margin-bottom:8px">What to fix, what evidence to prepare, and Google’s appeal steps.</p><ol class="steps">${steps}</ol></div><div>`
    + (x.fixFirst.length ? `<div class="box" style="background:#fffbeb;border-color:#fde68a;color:#78350f"><b>Fix these before you appeal</b><ol>${x.fixFirst.slice(0, 8).map((f) => `<li>${esc(f)}</li>`).join("")}</ol></div>` : "")
    + `<div class="box" style="background:#f8fafc"><b>Evidence Google accepts</b><ul>${x.evidence.map((e) => `<li>${esc(e)}</li>`).join("")}</ul></div>`
    + `<div class="box" style="background:#fef2f2;border-color:#fecaca;color:#991b1b"><b>Don’t</b><ul>${x.dont.map((d) => `<li>${esc(d)}</li>`).join("")}</ul></div>`
    + `<div class="box"><b>Soft or hard suspension?</b><p class="muted" style="margin-top:4px">${esc(SOFT_HARD)}</p></div>`
    + `</div></div>`;
}

/** The whole report as an HTML document. `link` opens the same check again. */
export function suspensionHtml(r: SuspensionReport, link: string): string {
  const b = r.business;
  const checked = new Date(r.checkedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
  const counts = (["risk", "warn", "pass", "info", "unknown"] as const).filter((k) => r.counts[k])
    .map((k) => `<span class="chip" style="${VERDICT_STYLE[k]}">${r.counts[k]} ${esc(COUNT_LABEL[k])}</span>`).join("");
  const note = STATE_NOTE[r.state];
  const noteHtml = note
    ? `<div class="note" style="${note.tone === "red" ? "background:#fef2f2;border-color:#fecaca;color:#991b1b" : "background:#fffbeb;border-color:#fde68a;color:#78350f"}">${esc(note.text)}</div>`
    : "";
  const sub = [b.category, b.address].filter(Boolean).map(esc).join(" · ");
  const rating = b.rating != null ? `★ ${b.rating.toFixed(1)}${b.reviews != null ? ` · ${b.reviews.toLocaleString("en-IN")} reviews` : ""}` : "";
  const areas = AREA_ORDER.map((area) => {
    const list = r.checks.filter((c) => c.area === area);
    // the heading stays on the same page as its first check
    return list.length ? `<div class="area"><div class="first"><h3>${esc(AREA_LABEL[area])}</h3>${check(list[0])}</div>${list.slice(1).map(check).join("")}</div>` : "";
  }).join("");
  const plan = recovery(r);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(`Suspension check · ${b.name}`)}</title><style>${CSS}</style></head><body>`
    + `<p class="brand">Google Business Profile suspension check</p>`
    + `<h1>${esc(b.name || "This business")}</h1>`
    + `<p class="muted">${sub}${sub ? " · " : ""}Checked ${esc(checked)}</p>`
    + `<div class="card" style="margin-top:14px"><div class="top">${gauge(r.score, r.level)}<div>`
    + `<span class="level" style="color:${LEVEL_INK[r.level]}">${esc(LEVEL_LABEL[r.level])}</span>`
    + `<p class="headline">${esc(r.headline)}</p><p style="color:#475569">${esc(r.summary)}</p><div class="chips">${counts}</div></div></div>`
    + `<div class="biz"><span>${rating ? esc(rating) : ""}${b.phone ? `${rating ? " · " : ""}${esc(b.phone)}` : ""}${b.website ? `${rating || b.phone ? " · " : ""}${esc(siteName(b.website))}` : ""}</span>`
    + `${safeUrl(b.mapsUrl) ? `<a href="${safeUrl(b.mapsUrl)}">Open on Google Maps</a>` : ""}</div></div>`
    + noteHtml
    + (r.recovery.urgent ? plan : "")
    + `<h2>${r.checks.length} checks against Google’s rules</h2>${areas}`
    + (r.recovery.urgent ? "" : plan)
    + `<p class="foot">${esc(sourceNote(r))}${safeUrl(link) ? ` Run this check again: <a href="${safeUrl(link)}">${esc(link)}</a>` : ""}</p>`
    + `</body></html>`;
}
