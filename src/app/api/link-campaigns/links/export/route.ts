import { api } from "@/lib/link-building/http";
import { linksCsv, readFilters } from "@/lib/link-building/links";

/** The links that match the same filters as the list, as a CSV file. */
export const GET = (request: Request) => api(request, async (user) => new Response(await linksCsv(user, readFilters(Object.fromEntries(new URL(request.url).searchParams), user.id)), {
  headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="my-links-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
}));
