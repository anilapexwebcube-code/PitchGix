// Which notifications a person wants in their bell. Safe to import from client components (no server code).
// Everything is on until they switch it off. A kind that is not in the list can never be switched off: mailbox and
// email problems, credits and payments, and any new kind until it gets a line here, so nothing important goes missing by accident.
import type { IconName } from "@/components/icons";
import type { NotificationKind } from "@/db/schema";
import { BUSINESS_TOOLS, type ToolKey } from "./tools";

export type NotifyChoice = {
  kind: NotificationKind; label: string; text: string; icon: IconName;
  /** shown to people who may open one of these tools */
  tools: readonly ToolKey[];
};

export const NOTIFY_CHOICES: readonly NotifyChoice[] = [
  { kind: "reply", label: "New replies", text: "Someone answered an email you sent.", icon: "reply", tools: ["outreach"] },
  { kind: "link_campaign", label: "Link campaigns", text: "A campaign was sent in, approved or changed, or its report is ready.", icon: "link", tools: ["link_building"] },
  { kind: "review", label: "Reviews and posts", text: "Replies and posts waiting for you, client answers and private notes.", icon: "reviews", tools: ["gmb_reviews", "gmb_get_reviews", "gmb_posts"] },
  { kind: "gbp", label: "Google profiles", text: "An account was connected, or a profile has a problem on Google.", icon: "store", tools: BUSINESS_TOOLS },
  { kind: "gmb_issue", label: "Issues given to you", text: "A teammate assigned you a fix from a profile audit.", icon: "audit", tools: ["gmb_audit"] },
  { kind: "audit_lead", label: "Audit requests", text: "A visitor asked for an audit through your website form.", icon: "code", tools: ["gmb_audit_widget"] },
  { kind: "grid_scan", label: "Map scans", text: "A scan is finished, or a scheduled one could not run.", icon: "pin", tools: ["gmb_grid_scan"] },
  { kind: "rank", label: "Rank alerts", text: "A Google position moved, or a website could not be read.", icon: "sortUp", tools: ["gmb_rank_alerts"] },
  { kind: "site_audit", label: "Site audits", text: "A website audit is ready, or it stopped.", icon: "globe", tools: ["gmb_site_audit"] },
];

const CAN_SWITCH = new Set<string>(NOTIFY_CHOICES.map((c) => c.kind));
export const canSwitch = (kind: string): kind is NotificationKind => CAN_SWITCH.has(kind);

/** The choices that mean something to a person with these tools. */
export const choicesFor = (tools: readonly ToolKey[]) => NOTIFY_CHOICES.filter((c) => c.tools.some((k) => tools.includes(k)));

/** `paused` holds back every kind that can be switched off; `off` is kept for when it ends. */
export type NotifyPrefs = { paused: boolean; off: NotificationKind[] };

/** Reads what was saved. Anything missing or broken counts as "on". */
export function readPrefs(saved: unknown): NotifyPrefs {
  const v = (saved && typeof saved === "object" ? saved : {}) as { paused?: unknown; off?: unknown };
  const off = Array.isArray(v.off) ? v.off.filter((k): k is NotificationKind => typeof k === "string" && canSwitch(k)) : [];
  return { paused: v.paused === true, off: [...new Set(off)] };
}

export const setKind = (p: NotifyPrefs, kind: NotificationKind, on: boolean): NotifyPrefs =>
  ({ ...p, off: on ? p.off.filter((k) => k !== kind) : [...new Set([...p.off, kind])] });

/** Should this person get this notification? */
export const wants = (p: NotifyPrefs, kind: string) => !canSwitch(kind) || (!p.paused && !p.off.includes(kind));
