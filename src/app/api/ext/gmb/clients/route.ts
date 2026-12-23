// Browser extension, Google Maps panel: the token user's own Business Profile audit clients (GET; an
// admin's token: every client), and "Send to PitchGix" (POST), which finds the user's client by its
// Google place / CID or adds it for them.
import { connection } from "next/server";
import { and, desc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { userFromToken } from "@/lib/api-tokens";
import { audit } from "@/lib/auth";
import { env } from "@/lib/env";
import { owned } from "@/lib/scope";

const unauthorized = () => Response.json({ error: "Connect the extension first: create a token in PitchGix under Browser extension, then paste it in the extension's Settings." }, { status: 401 });

export async function GET(req: Request) {
  await connection();
  const user = await userFromToken(req, ["gmb_audit"]);
  if (!user) return unauthorized();
  const rows = await db.select({ id: t.gmbClients.id, name: t.gmbClients.name, placeId: t.gmbClients.placeId, mapsUrl: t.gmbClients.mapsUrl, city: t.gmbClients.city, keywords: t.gmbClients.keywords })
    .from(t.gmbClients).where(owned(user, t.gmbClients.createdBy)).orderBy(desc(t.gmbClients.updatedAt)).limit(500);
  return Response.json({ clients: rows.map((r) => ({ ...r, url: `${env.appUrl}/gmb/audit/${r.id}` })) });
}

const Body = z.object({
  name: z.string().trim().min(1).max(200),
  placeId: z.string().trim().regex(/^([A-Za-z0-9_-]{10,300})?$/),
  cid: z.string().trim().regex(/^(\d{1,25})?$/),
  website: z.string().trim().max(500),
  phone: z.string().trim().max(40),
  address: z.string().trim().max(400),
  city: z.string().trim().max(80),
  keywords: z.array(z.string().trim().min(1).max(80)).max(3),
});

export async function POST(req: Request) {
  await connection();
  const user = await userFromToken(req, ["gmb_audit"]);
  if (!user) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "The listing details were not complete." }, { status: 400 });
  const v = parsed.data;
  const mapsUrl = v.cid ? `https://maps.google.com/?cid=${v.cid}` : "";
  const website = /^https?:\/\//i.test(v.website) ? v.website : "";
  const match = [v.placeId ? eq(t.gmbClients.placeId, v.placeId) : null, mapsUrl ? eq(t.gmbClients.mapsUrl, mapsUrl) : null].filter((x) => x != null);
  if (match.length) {
    // only one of this user's clients: another user's client of the same business stays theirs
    const [found] = await db.select({ id: t.gmbClients.id }).from(t.gmbClients).where(and(or(...match), owned(user, t.gmbClients.createdBy))).limit(1);
    if (found) return Response.json({ id: found.id, created: false, url: `${env.appUrl}/gmb/audit/${found.id}` });
  }
  const [row] = await db.insert(t.gmbClients).values({
    name: v.name, placeId: v.placeId, mapsUrl, website, phone: v.phone, address: v.address, city: v.city,
    keywords: [...new Set(v.keywords.map((k) => k.toLowerCase()))], createdBy: user.id,
  }).returning({ id: t.gmbClients.id });
  await audit(user.id, "gmb.client.create", { id: row.id, from: "extension" });
  return Response.json({ id: row.id, created: true, url: `${env.appUrl}/gmb/audit/${row.id}` });
}
