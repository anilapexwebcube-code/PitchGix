// A post as Google returns it, in the shape the page shows. Pure, so it can be tested.
import type { GbpPost } from "../gbp-api";
import { CTAS, type GooglePost } from "./types";

const TYPE: Record<string, GooglePost["type"]> = { STANDARD: "Update", EVENT: "Event", OFFER: "Offer", ALERT: "Alert" };
const STATE: Record<string, GooglePost["state"]> = { LIVE: "live", PROCESSING: "checking", SCHEDULED: "scheduled", RECURRING: "scheduled", REJECTED: "rejected" };
const ORDER: GooglePost["state"][] = ["live", "scheduled", "checking", "rejected", "other"];
const web = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : "");

export function fromGooglePosts(list: GbpPost[]): GooglePost[] {
  return list.map((p): GooglePost => ({
    name: p.name, type: TYPE[p.topicType ?? ""] ?? "Update", state: STATE[p.state ?? ""] ?? "other", text: p.summary ?? "", title: p.event?.title ?? "",
    photo: /^https:\/\//i.test(p.media?.[0]?.googleUrl ?? "") && p.media?.[0]?.mediaFormat !== "VIDEO" ? p.media![0].googleUrl! : "",
    button: CTAS.find((c) => c.google && c.google === p.callToAction?.actionType)?.label ?? "", buttonUrl: web(p.callToAction?.url),
    coupon: p.offer?.couponCode ?? "", terms: p.offer?.termsConditions ?? "", at: (p.state === "SCHEDULED" ? p.scheduledTime : "") || p.createTime || "", url: web(p.searchUrl),
  })).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || b.at.localeCompare(a.at));
}
