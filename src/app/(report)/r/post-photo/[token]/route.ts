// A picture of a Google post. Public, because Google fetches it; the address holds a long random part.
import { readPhoto } from "@/lib/gmb/posts/store";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const data = await readPhoto((await params).token);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "content-type": "image/jpeg", "content-length": String(data.length), "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" } });
}
