import { partOf, supportApi } from "@/lib/support/http";
import { addFile } from "@/lib/support/store";

/** Uploads a file for a new ticket. The request body is the file, or the first part of a large one; ?name and ?size describe it. */
export const POST = (request: Request) => supportApi(request, async (user) => {
  const q = new URL(request.url).searchParams;
  return addFile(user, { name: q.get("name") ?? "", size: Number(q.get("size")) }, await partOf(request));
});
