import { z } from "zod";
import { CampaignUpdate } from "@/lib/link-building/input";
import { api, body, uuid } from "@/lib/link-building/http";
import { LinkError, deleteCampaign, getCampaign, getHistory, getLinks, moveCampaign, updateCampaign } from "@/lib/link-building/store";

type Ctx = { params: Promise<{ id: string }> };

/** One campaign with its business, strategy, planned links and history. */
export const GET = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const id = uuid((await params).id), campaign = await getCampaign(user, id);
  if (!campaign) throw new LinkError("This campaign no longer exists.", 404);
  const [links, history] = await Promise.all([getLinks(user, id), getHistory(user, id)]);
  return { campaign, links, history };
});
/** Saves a draft, or changes to a submitted or started campaign: an admin's, or its user's while an improvement is approved. */
export const PUT = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const { revision, ...input } = await body(request, CampaignUpdate);
  return updateCampaign(user, uuid((await params).id), input, revision);
});
/** Takes the campaign one step further. A rejection needs a reason. Admins only. */
export const PATCH = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const { step, reason } = await body(request, z.object({ step: z.enum(["review", "approve", "reject", "pause", "resume", "complete"]), reason: z.string().trim().max(1_000).default("") }), 5_000);
  await moveCampaign(user, uuid((await params).id), step, step === "reject" ? reason : "");
}, { admin: true });
/** Its user can delete a campaign until it is submitted, an admin at any time. */
export const DELETE = (request: Request, { params }: Ctx) => api(request, async (user) => deleteCampaign(user, uuid((await params).id)));
