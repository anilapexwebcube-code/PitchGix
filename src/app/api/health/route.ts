import { connection } from "next/server";
import { pool } from "@/db";

export async function GET() {
  await connection();
  try {
    await pool().query("SELECT 1");
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
