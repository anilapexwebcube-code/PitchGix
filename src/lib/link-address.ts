/** A full address: an email address gets mailto:, a bare website https://. A {{variable}} stays as it is. */
export function linkAddress(typed: string): string {
  const u = typed.trim();
  if (!u || /^(https?:|mailto:|tel:|\{\{)/i.test(u)) return u;
  return /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(u) ? `mailto:${u}` : `https://${u.replace(/^\/+/, "")}`;
}
