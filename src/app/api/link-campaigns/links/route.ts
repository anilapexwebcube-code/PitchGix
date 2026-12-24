import { api, body } from "@/lib/link-building/http";
import { NewLink, listLinks, readFilters, saveLink } from "@/lib/link-building/links";

/** The links of every campaign. Filters: ?q= &campaign= &type= &status= &page= */
export const GET = (request: Request) => api(request, (user) => listLinks(user, readFilters(Object.fromEntries(new URL(request.url).searchParams), user.id)));

/** Adds a link by hand. Admins only. */
export const POST = (request: Request) => api(request, async (user) => {
  const { campaignId, ...link } = await body(request, NewLink, 20_000);
  return saveLink(user, link, { campaignId });
}, { admin: true, created: true });
