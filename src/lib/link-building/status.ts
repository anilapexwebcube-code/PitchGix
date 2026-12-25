// The life of a Link Building campaign: its statuses, and the steps an admin can take. Shared by the server and the pages.
import type { LinkCampaignStatus, LinkRequestKind, LinkRequestStatus } from "@/db/schema";

export const STATUS_LABEL: Record<LinkCampaignStatus, string> = {
  draft: "Draft", submitted: "Submitted", review: "In review", approved: "Approved", rejected: "Rejected", active: "Active", paused: "Paused", completed: "Completed",
};
export const STATUSES = Object.keys(STATUS_LABEL) as LinkCampaignStatus[];
/** Started: it has dates and paid its credits. */
export const launched = (s: LinkCampaignStatus) => s === "active" || s === "paused" || s === "completed";
/** Not sent for approval, or sent back: it may be incomplete. */
export const unsent = (s: LinkCampaignStatus) => s === "draft" || s === "rejected";

export type Step = "review" | "approve" | "reject" | "start" | "pause" | "resume" | "complete";
type Rule = { label: string; from: LinkCampaignStatus[]; to: LinkCampaignStatus };
/** Every step is for admins only. */
export const STEPS: Record<Step, Rule> = {
  review: { label: "Review", from: ["submitted"], to: "review" },
  approve: { label: "Approve", from: ["submitted", "review"], to: "approved" },
  reject: { label: "Reject", from: ["submitted", "review", "approved"], to: "rejected" },
  start: { label: "Start", from: ["approved"], to: "active" },
  resume: { label: "Resume", from: ["paused", "completed"], to: "active" },
  pause: { label: "Pause", from: ["active"], to: "paused" },
  complete: { label: "Complete", from: ["active", "paused"], to: "completed" },
};
/** Whether the viewer may edit and delete the campaign freely. Its user sets it up and submits it; from then on that is for admins. */
export const canChange = (status: LinkCampaignStatus, admin: boolean) => admin || unsent(status);
/** The steps open to the viewer now, the most likely one first; none for a user. `left`: planned links not posted yet. */
export const stepsFor = (status: LinkCampaignStatus, admin: boolean, left: number): Step[] =>
  (Object.keys(STEPS) as Step[]).filter((k) => admin && STEPS[k].from.includes(status) && (status !== "completed" || left > 0));

/** Whether its user asks an admin to improve or delete the campaign. Before it is submitted they do both themselves. */
export const canRequest = (status: LinkCampaignStatus) => !unsent(status);
export const REQUEST_KIND: Record<LinkRequestKind, string> = { improvement: "Improvement", deletion: "Deletion" };
export const REQUEST_STATUS: Record<LinkRequestStatus, string> = { pending: "Pending", approved: "Approved", rejected: "Rejected", completed: "Completed", closed: "Closed" };
export const REQUEST_MAX = 2_000;
export type Decision = "approve" | "reject" | "complete";
/** What an admin can do with a request now. An approved improvement is completed once the work is done. */
export const decisionsFor = (kind: LinkRequestKind, status: LinkRequestStatus): Decision[] =>
  status === "pending" ? ["approve", "reject"] : status === "approved" && kind === "improvement" ? ["complete"] : [];
/** Still waiting for an admin, to decide or to do the work. */
export const requestOpen = (kind: LinkRequestKind, status: LinkRequestStatus) => decisionsFor(kind, status).length > 0;

/** An approved improvement lets the user who asked for it edit the campaign, until an admin completes the request. It never lets them delete it. */
export const letsEdit = (r: { kind: LinkRequestKind; status: LinkRequestStatus }) => r.kind === "improvement" && r.status === "approved";

/** The campaign ID people see. */
export const campaignCode = (n: number) => `LB-${n}`;
