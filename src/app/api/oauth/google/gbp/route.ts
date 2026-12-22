// Starts the Google sign-in that connects a Google account's Business Profiles (Business profiles page).
import { connection } from "next/server";
import { startGbp } from "@/lib/gmb/gbp-oauth";

export async function GET() {
  await connection();
  return startGbp();
}
