import { readBytes } from "@/lib/gmb/tool-request";
import { addFile } from "@/lib/webmail/files";
import { mailApi } from "@/lib/webmail/http";
import { needMail } from "@/lib/webmail/ready";
import { PART_BYTES } from "@/lib/webmail/shared";

/** Adds a file to a draft. The request body is the file, or the first part of a large one; ?draft, ?name, ?type, ?size and ?inline describe it. */
export const POST = (request: Request) => mailApi(request, async (user) => {
  await needMail();
  const q = new URL(request.url).searchParams;
  return addFile(user.id, {
    draftId: q.get("draft") ?? "", name: q.get("name") ?? "", mime: q.get("type") ?? "", size: Number(q.get("size")), inline: q.get("inline") === "1",
  }, Buffer.from(await readBytes(request, PART_BYTES, "The upload was not complete. Try again.")));
});
