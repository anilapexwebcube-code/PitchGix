// What an entry of the activity log came to, in one word. No server-only code: the page and the tests use it too.
import type { IconName } from "@/components/icons";

type Tone = "gray" | "green" | "blue" | "amber" | "red" | "violet";
/** Every status has its own word and picture, so none depends on its colour. */
export const STATUS = {
  added: { label: "Added", tone: "green", icon: "plus" },
  done: { label: "Done", tone: "green", icon: "check" },
  completed: { label: "Completed", tone: "green", icon: "check" },
  approved: { label: "Approved", tone: "green", icon: "check" },
  paid: { label: "Paid", tone: "green", icon: "dollar" },
  on: { label: "Switched on", tone: "green", icon: "check" },
  started: { label: "Started", tone: "blue", icon: "play" },
  sent: { label: "Sent", tone: "blue", icon: "send" },
  posted: { label: "Posted", tone: "blue", icon: "megaphone" },
  shared: { label: "Shared", tone: "blue", icon: "link" },
  downloaded: { label: "Downloaded", tone: "blue", icon: "download" },
  planned: { label: "Planned", tone: "violet", icon: "calendar" },
  requested: { label: "Requested", tone: "amber", icon: "clock" },
  paused: { label: "Paused", tone: "amber", icon: "pause" },
  refunded: { label: "Refunded", tone: "amber", icon: "undo" },
  changed: { label: "Changed", tone: "gray", icon: "compose" },
  draft: { label: "Draft", tone: "gray", icon: "folder" },
  unblocked: { label: "Unblocked", tone: "gray", icon: "undo" },
  off: { label: "Switched off", tone: "gray", icon: "minimise" },
  cancelled: { label: "Cancelled", tone: "gray", icon: "x" },
  blocked: { label: "Blocked", tone: "red", icon: "block" },
  declined: { label: "Declined", tone: "red", icon: "x" },
  removed: { label: "Removed", tone: "red", icon: "trash" },
} as const satisfies Record<string, { label: string; tone: Tone; icon: IconName }>;
export type Status = keyof typeof STATUS;

/** The status of one entry: the usual one of its action, unless its own details say more (on or off, credits taken away, a package that ends). */
export function statusOf(action: string, usual: Status, d: Record<string, unknown>): Status {
  if (usual === "changed" && typeof d.on === "boolean") return d.on ? "on" : "off";
  if (action === "link.credits" && typeof d.amount === "number" && d.amount < 0) return "removed";
  if (action === "credits.package") return !d.name ? "removed" : d.renews === false ? "cancelled" : typeof d.months === "number" ? "added" : usual;
  if (action === "settings.creditsCard") return d.saved ? "added" : "removed";
  if (action === "inbox.compose" && d.planned === true) return "planned";
  return usual;
}
