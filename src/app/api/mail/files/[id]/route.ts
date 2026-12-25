import { readBytes } from "@/lib/gmb/tool-request";
import { FileError, addPart, readFile, removeFile } from "@/lib/webmail/files";
import { fileResponse, mailApi } from "@/lib/webmail/http";
import { PART_BYTES } from "@/lib/webmail/shared";

type Props = { params: Promise<{ id: string }> };

export const GET = (request: Request, { params }: Props) => mailApi(request, async (user) => {
  const f = await readFile(user.id, (await params).id);
  if (!f) throw new FileError("This file no longer exists.", 404);
  if (!f.data) throw new FileError("Files are kept here for 30 days after sending. Look in the Sent folder of your mailbox.", 410);
  return fileResponse({ ...f, data: f.data }, true);
});

/** The next part of a large file: ?at= is how many bytes are already there. */
export const PUT = (request: Request, { params }: Props) => mailApi(request, async (user) => {
  await addPart(user.id, (await params).id, Number(new URL(request.url).searchParams.get("at")), Buffer.from(await readBytes(request, PART_BYTES, "The upload was not complete. Try again.")));
});

export const DELETE = (request: Request, { params }: Props) => mailApi(request, async (user) => { await removeFile(user.id, (await params).id); });
