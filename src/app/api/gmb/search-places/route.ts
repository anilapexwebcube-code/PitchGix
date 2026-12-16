import { PlacesSearchError, searchPlacesByText } from "@/lib/gmb/places";

const MAX_BODY_BYTES = 2_048;

async function readQuery(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new PlacesSearchError("Provide a business name or address to search.", 400);

  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new PlacesSearchError("The business search is too long.", 413);
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new PlacesSearchError("The request body must be valid JSON.", 400);
  }
  if (typeof body !== "object" || body === null || !("query" in body) || typeof body.query !== "string") {
    throw new PlacesSearchError("Provide a business name or address in the query field.", 400);
  }
  return body.query;
}

function isCrossOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin !== new URL(request.url).origin;
  } catch {
    return true;
  }
}

export async function POST(request: Request) {
  if (isCrossOrigin(request)) {
    return Response.json({ message: "Cross-origin business searches aren’t allowed." }, { status: 403 });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json({ message: "Send the business search as JSON." }, { status: 415 });
  }

  try {
    const query = await readQuery(request);
    const places = await searchPlacesByText(query);
    return Response.json({ places }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof PlacesSearchError ? error.status : 502;
    const message = error instanceof PlacesSearchError
      ? error.message
      : "Google Places search failed unexpectedly. Please try again.";
    return Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
