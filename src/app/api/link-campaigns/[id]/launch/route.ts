import { api, uuid } from "@/lib/link-building/http";
import { launchCampaign } from "@/lib/link-building/store";

/** Launches the saved draft: checks it, uses the credits and plans every link. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) => api(request, async (user) => launchCampaign(user, uuid((await params).id)));
