import { z } from "zod";
import { CampaignUpdate } from "@/lib/link-building/input";
import { api, body, uuid } from "@/lib/link-building/http";
import { LinkError, deleteCampaign, getCampaign, getHistory, getLinks, setCampaignStatus, updateCampaign } from "@/lib/link-building/store";

type Ctx = { params: Promise<{ id: string }> };

/** One campaign with its business, strategy, planned links and history. */
export const GET = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const id = uuid((await params).id), campaign = await getCampaign(user, id);
  if (!campaign) throw new LinkError("This campaign no longer exists.", 404);
  const [links, history] = await Promise.all([getLinks(id), getHistory(id)]);
  return { campaign, links, history };
});
/** Saves a draft, or changes to a launched campaign. */
export const PUT = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const { revision, ...input } = await body(request, CampaignUpdate);
  return updateCampaign(user, uuid((await params).id), input, revision);
});
/** Pauses or resumes. */
export const PATCH = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const { status } = await body(request, z.object({ status: z.enum(["active", "paused"]) }), 1_000);
  await setCampaignStatus(user, uuid((await params).id), status);
});
export const DELETE = (request: Request, { params }: Ctx) => api(request, async (user) => deleteCampaign(user, uuid((await params).id)));
