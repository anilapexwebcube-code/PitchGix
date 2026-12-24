import { api, uuid } from "@/lib/link-building/http";
import { submitCampaign } from "@/lib/link-building/store";

/** Sends the saved draft to the admins for approval. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) => api(request, async (user) => submitCampaign(user, uuid((await params).id)));
