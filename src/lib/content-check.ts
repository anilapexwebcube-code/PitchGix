// "Inbox tips" for a cold email. These are common cold-outreach practice, not rules published by Google:
// they keep emails short, personal and plain, which is what one-to-one mail looks like.
// Client-safe (no server imports).

export type ContentTip = { level: "warn" | "tip"; text: string };

const SHORTENERS = /\b(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|cutt\.ly|shorturl\.at|rb\.gy)\//i;

export function contentTips(subject: string, html: string, opts: { followUp?: boolean } = {}): ContentTip[] {
  const tips: ContentTip[] = [];
  const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const words = text ? text.split(" ").length : 0;
  const hrefs = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  const links = new Set([...hrefs, ...(text.match(/\bhttps?:\/\/\S+/gi) || [])].map((u) => u.replace(/[.,)]+$/, ""))).size;
  const images = (html.match(/<img\b/gi) || []).length;
  const personal = /\{\{/.test(subject + html);

  if (SHORTENERS.test(html)) tips.push({ level: "warn", text: "Link shorteners (bit.ly and similar) are widely used by spammers. Use the full link." });
  if (images) tips.push({ level: "warn", text: `${images} image(s). A first-contact email reads best as plain text - no images.` });
  if (links > 2) tips.push({ level: "warn", text: `${links} links. Keep a cold email to 1-2 links, or none in the first email.` });
  if (!opts.followUp && !personal) tips.push({ level: "warn", text: "No personal details. Add {{first_name}}, {{domain}} or a line about their site so every email is different." });
  const subj = subject.replace(/\{\{[^}]*\}\}/g, "x");
  if (subj && (subj === subj.toUpperCase() && /[A-Z]{4}/.test(subj))) tips.push({ level: "warn", text: "Subject is all capitals. Write it like a normal sentence." });
  if (/[!?]{2,}|\$\$|\bfree\b|\bguarantee/i.test(subj)) tips.push({ level: "tip", text: "Subject has sales-style words or !!/$$ - plain subjects look like real one-to-one mail." });
  if (subj.length > 60) tips.push({ level: "tip", text: "Long subject. 3-7 words is typical for outreach." });
  if (words > 180) tips.push({ level: "tip", text: `${words} words. Short emails (under about 150 words) get answered more often.` });
  return tips;
}
