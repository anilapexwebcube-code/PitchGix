// Calls from the Link Building pages to their API. A failed call gives { error } with a message to show.
import type { ActionResult } from "@/components/forms";
import type { SavedMedia } from "@/lib/link-building/store";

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

export const uploadImage = (id: string, kind: "logo" | "gallery", file: File) =>
  answer<SavedMedia>(() => fetch(`/api/link-campaigns/${id}/media?${new URLSearchParams({ kind, name: file.name })}`, { method: "POST", headers: { "Content-Type": file.type }, body: file }));

const act = async (send: Promise<object | Failed>, message: (r: object) => string): Promise<ActionResult> => {
  const r = await send;
  return "error" in r ? { ok: false, error: String(r.error) } : { ok: true, message: message(r) };
};
/** The actions of a campaign, with a result to show. */
export const linkCampaign = {
  pause: (id: string) => act(sendJson("PATCH", `/api/link-campaigns/${id}`, { status: "paused" }), () => "Campaign paused."),
  resume: (id: string) => act(sendJson("PATCH", `/api/link-campaigns/${id}`, { status: "active" }), () => "Campaign resumed."),
  remove: (id: string) => act(sendJson("DELETE", `/api/link-campaigns/${id}`), (r) => { const n = "returned" in r ? Number(r.returned) : 0; return `Campaign deleted.${n ? ` ${n} credit${n === 1 ? "" : "s"} came back.` : ""}`; }),
  post: (id: string, link: string, posted: boolean, url = "") => act(sendJson("PATCH", `/api/link-campaigns/${id}/links/${link}`, { posted, url }), () => (posted ? "Marked as posted." : "Set back to planned.")),
};
