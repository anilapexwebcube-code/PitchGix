// The life of a Link Building campaign: its statuses, and the steps an admin can take. Shared by the server and the pages.
import type { LinkCampaignStatus } from "@/db/schema";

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
/** Whether the viewer may edit or delete the campaign. Its user sets it up and submits it; from then on only an admin changes it. */
export const canChange = (status: LinkCampaignStatus, admin: boolean) => admin || unsent(status);
/** The steps open to the viewer now, the most likely one first; none for a user. `left`: planned links not posted yet. */
export const stepsFor = (status: LinkCampaignStatus, admin: boolean, left: number): Step[] =>
  (Object.keys(STEPS) as Step[]).filter((k) => admin && STEPS[k].from.includes(status) && (status !== "completed" || left > 0));

/** The campaign ID people see. */
export const campaignCode = (n: number) => `LB-${n}`;
