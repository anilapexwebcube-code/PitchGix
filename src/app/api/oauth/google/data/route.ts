// Starts the Google sign-in that links Search Console and Analytics to one site audit.
import { connection, type NextRequest } from "next/server";
import { startGoogleData } from "@/lib/site-audit/google-oauth";

export async function GET(req: NextRequest) {
  await connection();
  return startGoogleData(req.nextUrl.searchParams.get("project") ?? "");
}
