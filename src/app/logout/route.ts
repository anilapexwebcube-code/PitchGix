// Sign out. A normal form post, not a server action: its address never changes, so it also works from a tab
// that was open before a new version went live, and the landing page opens as a full page load.
import { NextResponse, type NextRequest } from "next/server";
import { destroySession } from "@/lib/auth";

export async function POST(req: NextRequest) {
  // only our own pages may sign someone out
  const origin = req.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== req.headers.get("host")) {
    return new Response("Forbidden", { status: 403 });
  }
  try {
    await destroySession();
  } catch (e) {
    // the database did not answer: say so instead of pretending the session is gone
    console.error("logout", e);
    return new Response("Could not sign you out. Go back and try again.", { status: 503 });
  }
  // 303: the browser opens the landing page with GET
  return new NextResponse(null, { status: 303, headers: { location: "/home" } });
}

/** Opened by hand (or reloaded): nothing is signed out, "/" picks the right page. */
export function GET() {
  return new NextResponse(null, { status: 307, headers: { location: "/" } });
}
