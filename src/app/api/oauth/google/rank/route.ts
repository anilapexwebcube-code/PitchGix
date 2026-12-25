// Starts the Google sign-in that connects Search Console to Rank alerts.
import { connection } from "next/server";
import { startRankGoogle } from "@/lib/gmb/rank/oauth";

export async function GET() {
  await connection();
  return startRankGoogle();
}
