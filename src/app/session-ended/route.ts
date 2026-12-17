// Where requireUser() sends a visitor whose session has ended (expired, signed out elsewhere, disabled).
// Pages cannot change cookies, so the old cookie is cleared here.
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { CLEAR_COOKIE, SESSION_COOKIE } from "@/lib/session-cookie";

export async function GET(req: NextRequest) {
  // In-app navigation asks for page data first. An answer that is not page data makes the browser open this
  // address itself, so the cookie is really cleared and the address bar shows the page it ends on.
  if (req.headers.has("rsc") || req.nextUrl.searchParams.has("_rsc")) {
    return new Response(null, { headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  }
  const next = safeNext(req.nextUrl.searchParams.get("next") || "/");
  const go = (location: string) => new NextResponse(null, { status: 307, headers: { location, "cache-control": "no-store" } });
  // signed in again in another tab meanwhile
  if (await getCurrentUser()) return go(next);
  // from the dashboard: the landing page; from a page inside the app: sign in, then back to it
  const res = go(/^\/(\?|$)/.test(next) ? "/home" : `/login?next=${encodeURIComponent(next)}`);
  res.cookies.set(SESSION_COOKIE, "", CLEAR_COOKIE);
  return res;
}
