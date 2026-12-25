// The one message a day: the email and the Slack text list the same alerts.
import { ruleLabel, shown } from "./rules";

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
export function slackText(site: string, list: Told[], url: string): string {
  const more = list.length - 25;
  return [`*${slackEsc(`Rank alerts for ${site}`)}*`, ...list.slice(0, 25).map((a) => `• *${slackEsc(a.keyword)}*: ${slackEsc(a.text)}${places(a) ? ` (${places(a)})` : ""}`), ...(more > 0 ? [`and ${more} more`] : []), `<${url}|Open the rankings>`].join("\n");
}

/** Only Slack's own incoming webhooks: the address is called from the server. */
export const isSlackHook = (u: string) => /^https:\/\/hooks\.slack\.com\/(services|workflows|triggers)\/[A-Za-z0-9/_-]{10,300}$/.test(u);
