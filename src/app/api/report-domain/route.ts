// Asked by our own check of a report domain (src/lib/share-links/domain.ts): the answer proves the name reaches this app.
import { connection } from "next/server";
import { domainProof } from "@/lib/share-links/domain";

export async function GET(req: Request) {
  await connection();
  const nonce = new URL(req.url).searchParams.get("n") ?? "", host = req.headers.get("host") ?? "";
  if (!/^[0-9a-f]{24}$/.test(nonce) || !host) return new Response("Bad request", { status: 400 });
  return Response.json({ proof: domainProof(host, nonce) }, { headers: { "cache-control": "no-store" } });
}
