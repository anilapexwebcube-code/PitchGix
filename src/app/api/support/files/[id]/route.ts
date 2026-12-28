import { partOf, supportApi } from "@/lib/support/http";
import { SupportError, addPart, readFile } from "@/lib/support/store";
import { fileResponse } from "@/lib/webmail/http";

type Props = { params: Promise<{ id: string }> };

/** A file of a ticket: a picture opens, everything else is a download. */
export const GET = (request: Request, { params }: Props) => supportApi(request, async (user) => {
  const file = await readFile(user, (await params).id);
  if (!file) throw new SupportError("This file no longer exists.", 404);
  return fileResponse(file, true);
});

/** The next part of a large file: ?at= is how many bytes are already there. */
export const PUT = (request: Request, { params }: Props) => supportApi(request, async (user) =>
  addPart(user, (await params).id, Number(new URL(request.url).searchParams.get("at") ?? NaN), await partOf(request)));
