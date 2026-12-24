import { api, uuid } from "@/lib/link-building/http";
import { launchCampaign } from "@/lib/link-building/store";

/** Starts an approved campaign: checks it, uses the credits and plans every link. Admins only. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) => api(request, async (user) => launchCampaign(user, uuid((await params).id)), { admin: true });
