// The one message a day: the email and the Slack text list the same alerts.
import { ruleLabel, shown, type Counts, type Moved } from "./rules";

export type Told = { about: string; keyword: string; rule: string; up: boolean | null; text: string; from: number | null; to: number | null; page: string; day: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dayName = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
const places = (a: Told) => (a.from == null && a.to == null ? "" : `${shown(a.from)} to ${shown(a.to)}`);
const path = (u: string) => { try { const x = new URL(u); return x.pathname + x.search; } catch { return u; } };

export function headline(site: string, list: Told[]): string {
  const n = `${list.length} rank ${list.length === 1 ? "alert" : "alerts"} for ${site}`;
  const up = list.filter((a) => a.up).length, down = list.filter((a) => a.up === false).length;
  return list.length === 1 ? `${site}: “${list[0].keyword}” ${list[0].text.charAt(0).toLowerCase()}${list[0].text.slice(1)}` : up && down ? `${n}: ${up} good, ${down} to look at` : n;
}

export function rankMail(site: string, list: Told[], url: string, why: string): { subject: string; html: string; text: string } {
  const subject = headline(site, list).replace(/[\r\n]+/g, " ").slice(0, 180);
  const row = (a: Told) => {
    const c = a.up ? "#047857" : a.up === false ? "#b91c1c" : "#475569";
    return `<tr><td style="padding:14px 0;border-bottom:1px solid #e2e8f0"><div style="font-weight:bold;color:#0f172a">${esc(a.keyword)}</div><div style="color:${c};font-weight:bold;font-size:14px">${a.up ? "Better" : a.up === false ? "Worse" : "Changed"}: ${esc(a.text)}</div><div style="font-size:13px;color:#64748b">${[places(a), ruleLabel(a.rule), dayName(a.day), a.page && path(a.page)].filter(Boolean).map((x) => esc(String(x))).join(" &middot; ")}</div></td></tr>`;
  };
  const html = `<div style="background:#eef2f7;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#334155"><div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:14px"><div style="padding:22px 28px;border-bottom:1px solid #e2e8f0;font-size:18px;font-weight:bold;color:#0f172a">Rank alerts for ${esc(site)}</div><div style="padding:8px 28px 26px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${list.map(row).join("")}</table><p style="margin:24px 0 0"><a href="${esc(url)}" style="display:inline-block;background:#006cd9;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px">Open the rankings</a></p></div></div><p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#64748b;text-align:center">${esc(why)}</p></div>`;
  const text = [`Rank alerts for ${site}`, "", ...list.map((a) => `- ${a.keyword}: ${a.text}${places(a) ? ` (${places(a)})` : ""}, ${dayName(a.day)}${a.page ? `\n  ${a.page}` : ""}`), "", `Open the rankings: ${url}`, "", why].join("\n");
  return { subject, html, text };
}

const slackEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function slackText(site: string, list: Told[], url: string, open = "Open the rankings"): string {
  const more = list.length - 25;
  return [`*${slackEsc(`Rank alerts for ${site}`)}*`, ...list.slice(0, 25).map((a) => `• *${slackEsc(a.keyword)}*: ${slackEsc(a.text)}${places(a) ? ` (${places(a)})` : ""}`), ...(more > 0 ? [`and ${more} more`] : []), `<${url}|${open}>`].join("\n");
}

// ---------- the weekly summary ----------

export type Week = {
  latest: string; keywords: number; now: Counts; before: Counts; average: number | null; averageBefore: number | null; moved: Moved;
  up: { keyword: string; by: number; position: number | null }[]; down: { keyword: string; by: number; position: number | null }[];
};
const against = (now: number, before: number) => (now === before ? "no change" : `${now > before ? "+" : "−"}${Math.abs(now - before)}`);
const facts = (w: Week): [string, string, string][] => [
  ["Average position", shown(w.average), w.average == null || w.averageBefore == null ? "" : `${shown(w.averageBefore)} a week before`],
  ["In the top 3", String(w.now.top3), against(w.now.top3, w.before.top3)], ["In the top 10", String(w.now.top10), against(w.now.top10, w.before.top10)],
  ["Moved up", String(w.moved.up), ""], ["Moved down", String(w.moved.down), ""], ["Same place", String(w.moved.same), ""],
];
const step = (x: Week["up"][number]) => `${Math.abs(x.by)} ${Math.abs(x.by) === 1 ? "place" : "places"} ${x.by > 0 ? "up" : "down"}, now ${shown(x.position)}`;

export function weeklyMail(site: string, w: Week, url: string): { subject: string; html: string; text: string } {
  const subject = `Your week on Google: ${site}`.replace(/[\r\n]+/g, " ").slice(0, 180), why = "You get this every Monday. Switch it off under Rank alerts in PitchGix.";
  const list = (title: string, rows: Week["up"], color: string) => rows.length ? `<h2 style="margin:24px 0 4px;font-size:15px;color:#0f172a">${title}</h2><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows.map((x) => `<tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#0f172a">${esc(x.keyword)}</td><td align="right" style="padding:8px 0 8px 12px;border-bottom:1px solid #e2e8f0;color:${color};font-weight:bold;font-size:14px;white-space:nowrap">${esc(step(x))}</td></tr>`).join("")}</table>` : "";
  const cells = facts(w).map(([k, v, d]) => `<td width="33%" style="padding:12px;border:1px solid #cbd5e1;vertical-align:top"><div style="font-size:12px;color:#64748b">${k}</div><div style="font-size:22px;font-weight:bold;color:#0f172a">${esc(v)}</div><div style="font-size:12px;color:#64748b">${esc(d) || "&nbsp;"}</div></td>`);
  const html = `<div style="background:#eef2f7;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#334155"><div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:14px"><div style="padding:22px 28px;border-bottom:1px solid #e2e8f0"><div style="font-size:18px;font-weight:bold;color:#0f172a">${esc(site)}</div><div style="font-size:13px;color:#64748b">${w.keywords} ${w.keywords === 1 ? "keyword" : "keywords"}, Google's numbers up to ${dayName(w.latest)}</div></div><div style="padding:20px 28px 26px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse"><tr>${cells.slice(0, 3).join("")}</tr><tr>${cells.slice(3).join("")}</tr></table>${list("Biggest gains", w.up, "#047857")}${list("Biggest drops", w.down, "#b91c1c")}<p style="margin:24px 0 0"><a href="${esc(url)}" style="display:inline-block;background:#006cd9;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px">Open the rankings</a></p></div></div><p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#64748b;text-align:center">${why}</p></div>`;
  const lines = (title: string, rows: Week["up"]) => (rows.length ? ["", title, ...rows.map((x) => `- ${x.keyword}: ${step(x)}`)] : []);
  return { subject, html, text: [subject, "", ...facts(w).map(([k, v, d]) => `${k}: ${v}${d ? ` (${d})` : ""}`), ...lines("Biggest gains", w.up), ...lines("Biggest drops", w.down), "", `Open the rankings: ${url}`, "", why].join("\n") };
}
export function weeklySlack(site: string, w: Week, url: string): string {
  const lines = (title: string, rows: Week["up"]) => (rows.length ? [`*${title}*`, ...rows.map((x) => `• ${slackEsc(x.keyword)}: ${step(x)}`)] : []);
  return [`*${slackEsc(`Your week on Google: ${site}`)}*`, facts(w).map(([k, v, d]) => `${k}: ${v}${d ? ` (${d})` : ""}`).join(" | "), ...lines("Biggest gains", w.up), ...lines("Biggest drops", w.down), `<${url}|Open the rankings>`].join("\n");
}

/** Only Slack's own incoming webhooks: the address is called from the server. */
export const isSlackHook = (u: string) => /^https:\/\/hooks\.slack\.com\/(services|workflows|triggers)\/[A-Za-z0-9/_-]{10,300}$/.test(u);
