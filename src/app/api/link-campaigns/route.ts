import { CampaignInput } from "@/lib/link-building/input";
import { api, body } from "@/lib/link-building/http";
import { createCampaign, listCampaigns } from "@/lib/link-building/store";

/** All Link Building campaigns, newest first, with their progress. */
export const GET = (request: Request) => api(request, async (user) => ({ campaigns: await listCampaigns(user) }));
/** Saves a new draft. */
export const POST = (request: Request) => api(request, async (user) => createCampaign(user, await body(request, CampaignInput)), { created: true });
