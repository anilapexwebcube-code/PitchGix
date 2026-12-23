// Browser extension: a rank grid scanned on Google Maps becomes the map-visibility result of the
// client's latest finished audit, which is then scored again.
import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { userFromToken } from "@/lib/api-tokens";
import { audit } from "@/lib/auth";
import { env } from "@/lib/env";
import { finishAudit } from "@/lib/gmb/audits";
import { canSeeGmbClient } from "@/lib/scope";
import type { AuditResults, GridData } from "@/lib/gmb/types";

const coord = (min: number, max: number) => z.number().finite().min(min).max(max);
const Body = z.object({
  clientId: z.string().uuid(),
  scannedAt: z.string().datetime(),
  grid: z.object({
    keyword: z.string().trim().min(1).max(120),
    size: z.number().int().min(3).max(15),
    spacingM: z.number().int().min(100).max(10_000),
    span: z.number().int().min(200).max(100_000),
    lat: coord(-90, 90),
    lng: coord(-180, 180),
    points: z.array(z.object({
      row: z.number().int().min(0).max(14),
      col: z.number().int().min(0).max(14),
      lat: coord(-90, 90),
      lng: coord(-180, 180),
      position: z.number().int().min(1).max(20).nullable(),
      failed: z.boolean().optional(),
      top: z.array(z.string().max(200)).max(3),
    })).min(1).max(225),
  }),
});

export async function POST(req: Request) {
  await connection();
  const user = await userFromToken(req, ["gmb_audit"]);
  if (!user) return Response.json({ error: "Connect the extension first: create a token in PitchGix under Browser extension, then paste it in the extension's Settings." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "The scan could not be read." }, { status: 400 });
  const { clientId, scannedAt, grid } = parsed.data;
  // only a client of the token's user (an admin's token: any)
  if (!(await canSeeGmbClient(user, clientId))) return Response.json({ error: "This client was not found in your PitchGix account." }, { status: 404 });
  const [a] = await db.select().from(t.gmbAudits).where(eq(t.gmbAudits.clientId, clientId)).orderBy(desc(t.gmbAudits.createdAt)).limit(1);
  if (!a) return Response.json({ error: "This client has no audit yet. Start an audit in PitchGix first, then save the scan again." }, { status: 404 });
  if (a.status !== "done") return Response.json({ error: "The client's latest audit has not finished yet. Save the scan again once it is done." }, { status: 409 });
  const results: AuditResults = { ...(a.results as AuditResults), grid: { ok: true, at: scannedAt, data: grid as GridData } };
  await db.update(t.gmbAudits).set({ results }).where(eq(t.gmbAudits.id, a.id));
  await finishAudit(a.id);
  await audit(user.id, "gmb.grid.save", { auditId: a.id, keyword: grid.keyword, size: grid.size, from: "extension" });
  return Response.json({ ok: true, url: `${env.appUrl}/gmb/audit/report/${a.id}` });
}
