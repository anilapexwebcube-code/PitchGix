// Calls from the Link Building pages to their API. A failed call gives { error } with a message to show.
import type { ActionResult } from "@/components/forms";
import type { LinkInput, campaignImages } from "@/lib/link-building/links";
import type { Health } from "@/lib/link-building/page-check";
import type { LinkRequestKind } from "@/db/schema";
import { REQUEST_KIND, STEPS, type Decision, type Step } from "@/lib/link-building/status";
import type { SavedMedia } from "@/lib/link-building/store";

const LINKS = "/api/link-campaigns/links";
export type Failed = { error: string };
const OFFLINE = "The server could not be reached. Check your connection and try again.";

async function answer<T extends object>(send: () => Promise<Response>): Promise<T | Failed> {
  try {
    const r = await send();
    const data = r.headers.get("content-type")?.includes("json") ? ((await r.json()) as T & { message?: string }) : null;
    if (r.ok && data) return data;
    return { error: data?.message ?? (r.status === 413 ? "This file is too large for the server." : r.redirected ? "Your session has ended. Sign in again in another tab, then try once more." : OFFLINE) };
  } catch { return { error: OFFLINE }; }
}

export const sendJson = <T extends object>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body: unknown = {}) =>
  answer<T>(() => fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));

export const uploadImage = (id: string, kind: SavedMedia["kind"], file: File) =>
  answer<SavedMedia>(() => fetch(`/api/link-campaigns/${id}/media?${new URLSearchParams({ kind, name: file.name })}`, { method: "POST", headers: { "Content-Type": file.type }, body: file }));

const cameBack = (r: object) => { const n = "returned" in r ? Number(r.returned) : 0; return n ? ` ${n} credit${n === 1 ? "" : "s"} came back.` : ""; };
const act = async (send: Promise<object | Failed>, message: (r: object) => string): Promise<ActionResult> => {
  const r = await send;
  return "error" in r ? { ok: false, error: String(r.error) } : { ok: true, message: message(r) };
};
export type ImageChoice = Awaited<ReturnType<typeof campaignImages>>[number];
export const loadImages = (campaign: string) => answer<{ images: ImageChoice[] }>(() => fetch(`/api/link-campaigns/${campaign}/media`));
export const loadReport = (id: string, report: string) => answer<{ name: string; rows: string[][] }>(() => fetch(`/api/link-campaigns/${id}/reports/${report}`));
export const checkLink = (id: string) => sendJson<{ health: Health; notes: string[] }>("POST", `${LINKS}/${id}/check`);
/** The actions of a campaign, with a result to show. */
export const linkCampaign = {
  /** Takes a campaign one step further; `reason` is for a rejection. */
  move: (id: string, step: Step, reason = "") => act(step === "start" ? sendJson("POST", `/api/link-campaigns/${id}/launch`) : sendJson("PATCH", `/api/link-campaigns/${id}`, { step, reason }), () => (step === "review" ? "Review started." : `Campaign ${step === "start" ? "started" : step === "pause" || step === "resume" || step === "complete" ? `${step}d` : STEPS[step].to}.`)),
  remove: (id: string) => act(sendJson("DELETE", `/api/link-campaigns/${id}`), (r) => `Campaign deleted.${cameBack(r)}`),
  /** Asks the admins to improve or delete a submitted campaign. */
  request: (id: string, kind: LinkRequestKind, message: string) => act(sendJson("POST", `/api/link-campaigns/${id}/requests`, { kind, message }), () => `${REQUEST_KIND[kind]} request sent. You see the answer under "Your requests".`),
  /** An admin's answer to a request; approving a deletion deletes the campaign. */
  decide: (request: string, kind: LinkRequestKind, decision: Decision, reply: string) => act(sendJson("PATCH", `/api/link-campaigns/requests/${request}`, { decision, reply }), (r) => (decision === "approve" && kind === "deletion" ? `Request approved and campaign deleted.${cameBack(r)}` : `Request ${decision === "approve" ? "approved" : `${decision}${decision === "complete" ? "d" : "ed"}`}.`)),
  /** Adds a link by hand, or saves the changes to one. */
  saveLink: (link: LinkInput, where: { campaignId: string } | { id: string }) => act("id" in where ? sendJson("PUT", `${LINKS}/${where.id}`, link) : sendJson("POST", LINKS, { ...link, ...where }), () => ("id" in where ? "Link saved." : "Link added.")),
  markLost: (id: string, lost: boolean) => act(sendJson("PATCH", `${LINKS}/${id}`, { lost }), () => (lost ? "Marked as lost." : "Marked as live.")),
  uploadProof: (id: string, file: File) => act(answer(() => fetch(`${LINKS}/${id}/proof?${new URLSearchParams({ name: file.name })}`, { method: "POST", headers: { "Content-Type": file.type }, body: file })), () => "Proof uploaded."),
  removeProof: (id: string) => act(sendJson("DELETE", `${LINKS}/${id}/proof`), () => "Proof removed."),
  generateReport: (id: string) => act(sendJson("POST", `/api/link-campaigns/${id}/reports`), () => "Report generated. Preview it, then publish it."),
  publishReport: (id: string, report: string, published: boolean) => act(sendJson("PATCH", `/api/link-campaigns/${id}/reports/${report}`, { published }), () => (published ? "Report published. The user can download it now." : "Report taken back.")),
  removeReport: (id: string, report: string) => act(sendJson("DELETE", `/api/link-campaigns/${id}/reports/${report}`), () => "Report deleted."),
  removeLink: (id: string) => act(sendJson("DELETE", `${LINKS}/${id}`), () => "Link removed."),
  saveAlt: (id: string, image: string, alt: string) => act(sendJson("PATCH", `/api/link-campaigns/${id}/media/${image}`, { alt }), () => "Alt text saved."),
  removeImage: (id: string, image: string) => act(sendJson("DELETE", `/api/link-campaigns/${id}/media/${image}`), () => "Image removed."),
  post: (id: string, link: string, posted: boolean, url = "") => act(sendJson("PATCH", `/api/link-campaigns/${id}/links/${link}`, { posted, url }), () => (posted ? "Marked as posted." : "Set back to planned.")),
};
