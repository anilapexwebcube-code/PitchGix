// What the inbox's browser and server parts both use. No server-only imports.
import type { BulkOptions, CampaignKind, DraftOptions, SpamPlace } from "@/db/schema";

export const LABEL_COLORS = ["gray", "blue", "sky", "teal", "green", "lime", "yellow", "orange", "red", "pink", "purple", "brown"] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];
/** Background and text of a label. Readable in light and dark mode because both are fixed. */
export const LABEL_LOOK: Record<LabelColor, { bg: string; fg: string }> = {
  gray: { bg: "#e2e8f0", fg: "#1e293b" }, blue: { bg: "#1d4ed8", fg: "#ffffff" }, sky: { bg: "#bae6fd", fg: "#0c4a6e" }, teal: { bg: "#0f766e", fg: "#ffffff" },
  green: { bg: "#15803d", fg: "#ffffff" }, lime: { bg: "#d9f99d", fg: "#365314" }, yellow: { bg: "#fde68a", fg: "#713f12" }, orange: { bg: "#fdba74", fg: "#7c2d12" },
  red: { bg: "#b91c1c", fg: "#ffffff" }, pink: { bg: "#fbcfe8", fg: "#831843" }, purple: { bg: "#7e22ce", fg: "#ffffff" }, brown: { bg: "#92400e", fg: "#ffffff" },
};
export const lookOf = (color: string) => LABEL_LOOK[color as LabelColor] ?? LABEL_LOOK.gray;

export type Label = { id: string; name: string; color: string };

export const FOLDERS = {
  inbox: "Inbox", starred: "Starred", snoozed: "Snoozed", important: "Important", sent: "Sent", scheduled: "Scheduled", drafts: "Drafts",
  all: "All mail", archived: "Archived", spam: "Spam", trash: "Trash",
} as const;
export type Folder = keyof typeof FOLDERS;
/** These work without the tables of migration 0029. */
export const BASIC_FOLDERS: Folder[] = ["inbox", "sent", "all", "archived"];

export type DraftFile = { id: string; name: string; mime: string; size: number; inline: boolean };
export type Draft = {
  id: string; mailboxId: string; to: string; cc: string; bcc: string; subject: string; html: string;
  options: DraftOptions; files: DraftFile[];
  /** why it did not go out the last time */
  error?: string;
};
export const NEW_OPTIONS: DraftOptions = { mode: "new", signature: true, plain: false, used: [] };

export const KINDS: Record<CampaignKind, string> = { update: "Update", offer: "Offer", newsletter: "Newsletter", approach: "Approach", followup: "Follow-up", deal: "Deal" };
export const NEW_BULK: BulkOptions = { kind: "update", lists: [], mailboxes: [], follow: [], unsubscribe: true };
/** Pasted addresses in one bulk email. More people come from a list. */
export const MAX_PASTED = 2000;
export const MAX_FOLLOW = 3;

/** Files of one email together. Outlook's own limit for what we send it is far lower. */
export const MAX_FILES_BYTES = 20 * 1024 * 1024;
export const MAX_FILES_MICROSOFT = 2 * 1024 * 1024;
export const maxFilesFor = (provider: string) => (provider === "microsoft" ? MAX_FILES_MICROSOFT : MAX_FILES_BYTES);
/** One upload request: hosting takes about 4.5 MB at a time. */
export const PART_BYTES = 3 * 1024 * 1024;
/** Programs: Gmail and Outlook refuse an email that carries one. */
export const isProgram = (name: string) => /\.(ade|adp|apk|appx|bat|cab|chm|cmd|com|cpl|dll|dmg|exe|hta|ins|iso|isp|jar|js|jse|lib|lnk|mde|msc|msi|msix|msp|mst|nsh|pif|ps1|scr|sct|sys|vb|vbe|vbs|vhd|vxd|wsc|wsf|wsh)$/i.test(name.trim());

export const fileSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** The seconds in which Send can be undone. */
export const UNDO_SECONDS = 10;

export type ThreadAct = "archive" | "inbox" | "trash" | "restore" | "spam" | "notspam" | "star" | "unstar" | "important" | "notimportant" | "read" | "unread" | "unsnooze";

/** What a dragged conversation carries: ids, with commas. */
export const MAIL_DRAG = "application/x-pgx-mail";

/** A spam test as the browser gets it. */
export type SpamView = { id: string; subject: string; at: string; results: { email: string; place: SpamPlace }[] };
export const spamView = (x: { id: string; subject: string; createdAt: Date; results: { email: string; place: SpamPlace }[] }): SpamView =>
  ({ id: x.id, subject: x.subject, at: x.createdAt.toISOString(), results: x.results.map(({ email, place }) => ({ email, place })) });
