// A client's "Connect with Google" on an invite link: checks the link, then sends them to Google's sign-in.
import { connection, type NextRequest } from "next/server";
import { startGbpInvite } from "@/lib/gmb/gbp-oauth";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  await connection();
  return startGbpInvite((await params).token);
}
