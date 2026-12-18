import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-cookie";

// Fast cookie-presence check. Real session validation happens on the server for every page and action.
// /api/ext/* is for the browser extension: it signs in with a personal access token instead of the cookie.
const PUBLIC = [/^\/login/, /^\/setup/, /^\/t\//, /^\/u\//, /^\/r\//, /^\/api\/health/, /^\/api\/cron/, /^\/api\/ext\//, /^\/api\/gmb\/(?:resolve-maps-link|search-places|meta-tags|place-reviews|review-response)$/, /^\/home$/, /^\/google-review-link$/, /^\/gmb\/meta-tags$/, /^\/ai-review-response-generator$/, /^\/meta-tag-generator$/, /^\/privacy$/, /^\/terms$/];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  if (!req.cookies.get(SESSION_COOKIE)?.value) {
    // Visitors who are not signed in see the landing page first.
    if (pathname === "/") return NextResponse.redirect(new URL("/home", req.url));
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/).*)"],
};
