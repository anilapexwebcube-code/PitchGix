import { connection, type NextRequest } from "next/server";
import { finishOAuth } from "@/lib/oauth-routes";

export async function GET(req: NextRequest) {
  await connection();
  return finishOAuth("microsoft", req.nextUrl.searchParams);
}
