// Request checks shared by the AI review response generator's two API routes.
import "server-only";

export class ToolRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ToolRequestError";
  }
}

const noStore = { "Cache-Control": "no-store" };

export const jsonError = (message: string, status: number, extra: Record<string, unknown> = {}) =>
  Response.json({ message, ...extra }, { status, headers: noStore });
export const jsonOk = (body: unknown) => Response.json(body, { headers: noStore });

export function isCrossOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin !== new URL(request.url).origin;
  } catch {
    return true;
  }
}

/** Reads a same-origin JSON body of at most maxBytes, without trusting Content-Length. */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (isCrossOrigin(request)) throw new ToolRequestError("Cross-origin requests aren’t allowed.", 403);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new ToolRequestError("Send the request as JSON.", 415);
  }
  const bytes = await readBytes(request, maxBytes);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ToolRequestError("The request body must be valid JSON.", 400);
  }
}

/** The body, read only up to `maxBytes`, whatever its Content-Length says. */
export async function readBytes(request: Request, maxBytes: number, tooLarge = "The request is too large."): Promise<Uint8Array> {
  const reader = request.body?.getReader();
  if (!reader) throw new ToolRequestError("The request is empty.", 400);
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new ToolRequestError(tooLarge, 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * What a failed request may tell its caller. Teammates see the real reason (an OpenAI key or billing problem
 * they can fix); visitors see a plain one, and database or connection details reach nobody.
 */
export function errorFor(error: unknown, member: boolean, fallback: string): { message: string; status: number } {
  if (error instanceof ToolRequestError) return { message: error.message, status: error.status };
  const message = error instanceof Error ? error.message : "";
  if (member && message && !/failed query|relation|column|syntax|ECONN|ETIMEDOUT|password|database/i.test(message)) {
    return { message, status: 502 };
  }
  return { message: fallback, status: 502 };
}
