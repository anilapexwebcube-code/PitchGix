import { FileError } from "@/lib/webmail/files";
import { fileResponse, mailApi } from "@/lib/webmail/http";
import { originalOf } from "@/lib/webmail/original";

export const maxDuration = 60;

/** One file of a received email (?file=0 is the first), read from the user's own mailbox. */
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) => mailApi(request, async (user) => {
  const n = Number(new URL(request.url).searchParams.get("file"));
  const mail = await originalOf(user.id, (await params).id).catch((e: Error) => { throw new FileError(e.message, 404); });
  const f = mail.attachments[n];
  if (!f) throw new FileError("This file no longer exists.", 404);
  return fileResponse({ name: f.filename || `file-${n + 1}`, mime: f.contentType, data: f.content });
});
