import { NextResponse, type NextRequest } from "next/server";

// Fast cookie-presence check. Real session validation happens on the server for every page and action.
const PUBLIC = [/^\/login/, /^\/setup/, /^\/t\//, /^\/u\//, /^\/api\/health/, /^\/api\/cron/, /^\/home$/, /^\/privacy$/, /^\/terms$/];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  if (!req.cookies.get("om_session")?.value) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
