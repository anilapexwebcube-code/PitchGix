// The two emails a customer can get: the request and the one reminder. The same words and the same link for everyone.
import { firstOf } from "./rules";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type AskMail = { business: string; address: string; logoUrl: string; name: string; note?: string; reminder: boolean; link: string; /** null: the customer answers "unsubscribe" instead */ unsubscribe: string | null };

export function askMail(m: AskMail): { subject: string; html: string; text: string } {
  const first = firstOf(m.name), biz = m.business;
  const subject = m.reminder ? `A small reminder from ${biz}` : `How did we do${first ? `, ${first}` : ""}?`;
  const hello = `Hi${first ? ` ${first}` : ""},`;
  const lines = m.reminder
    ? [`A few days ago we asked if you would share your experience with ${biz} in a Google review.`, "If you already did, thank you, and please ignore this email. If not, it only takes about a minute. We will not remind you again."]
    : [`Thank you for choosing ${biz}.`, ...(m.note?.trim() ? [m.note.trim()] : []), "Would you share your experience in a short Google review? It takes about a minute and helps other people decide."];
  const why = `You got this email because you were a customer of ${biz}.`;
  const p = (s: string) => `<p style="margin:0 0 16px;white-space:pre-line">${esc(s)}</p>`;
  const head = /^https:\/\//i.test(m.logoUrl) ? `<img src="${esc(m.logoUrl)}" alt="${esc(biz)}" style="display:block;max-height:52px;max-width:220px;border:0">` : `<span style="font-size:18px;font-weight:bold;color:#0f172a">${esc(biz)}</span>`;
  const stop = m.unsubscribe ? `<a href="${esc(m.unsubscribe)}" style="color:#64748b">Unsubscribe</a>` : "To stop these emails, answer with the word unsubscribe.";
  const html = `<div style="background:#eef2f7;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#334155"><div style="max-width:520px;margin:0 auto"><div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:14px;overflow:hidden"><div style="padding:22px 28px;border-bottom:1px solid #e2e8f0">${head}</div><div style="padding:26px 28px 24px">${p(hello)}${lines.map(p).join("")}<p style="margin:24px 0"><a href="${esc(m.link)}" style="display:inline-block;background:#006cd9;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 24px;border-radius:10px">Write a Google review</a></p>${p("You can also answer this email. It comes straight to us.")}<p style="margin:0">Thank you,<br>${esc(biz)}</p></div></div><p style="margin:16px 8px 0;font-size:12px;line-height:1.6;color:#64748b;text-align:center">${esc(why)} ${stop}${m.address ? `<br>${esc([biz, m.address].join(", "))}` : ""}</p></div></div>`;
  const text = [hello, "", ...lines.flatMap((l) => [l, ""]), `Write a Google review: ${m.link}`, "", "You can also answer this email. It comes straight to us.", "", "Thank you,", biz, "", why,
    m.unsubscribe ? `Unsubscribe: ${m.unsubscribe}` : "To stop these emails, answer with the word unsubscribe.", ...(m.address ? [[biz, m.address].join(", ")] : [])].join("\n");
  return { subject, html, text };
}
