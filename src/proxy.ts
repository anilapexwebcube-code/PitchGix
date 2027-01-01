import { NextResponse, type NextRequest } from "next/server";
import { PATH_HEADER, SESSION_COOKIE } from "@/lib/session-cookie";
import { widgetCsp } from "@/lib/gmb/widget/frame";
import { isReportHost } from "@/lib/share-links/domain";
import { ON_REPORT_DOMAIN, readDomainPath } from "@/lib/share-links/rules";

// Fast cookie-presence check. Real session validation happens on the server for every page and action.
// /api/ext/* is for the browser extension: it signs in with a personal access token instead of the cookie.
// The free GMB tools (pages and their /api/gmb/* routes) work without an account: each route limits itself
// per person, per network and per day (src/lib/gmb/tool-allowance.ts).
// The Google sign-in callback checks the session itself (a client using a Business Profile invite link has none).
// /api/stripe/hook accepts only messages that Stripe signed.
// /api/gmb/pdf and /api/gmb/docx check themselves: a signed-in teammate (?audit=) or a client report link (?token=).
const PUBLIC = [/^\/login/, /^\/logout$/, /^\/session-ended$/, /^\/setup/, /^\/t\//, /^\/u\//, /^\/r\//, /^\/api\/health/, /^\/api\/report-domain$/, /^\/api\/cron/, /^\/api\/brand\/logo$/, /^\/api\/oauth\/google\/callback$/, /^\/api\/ext\//, /^\/api\/gmb\/(pdf|docx|grid-pdf|grid-csv|deep-pdf|deep-docx|site-pdf|site-docx|rank-pdf|rank-docx)$/, /^\/api\/gmb\/(resolve-maps-link|search-places|place-reviews|review-response|meta-tags|suspension-check|suspension-check\/download)$/, /^\/api\/contact$/, /^\/home$/, /^\/(free-tools|ai-review-response-generator|google-review-link|meta-tag-generator|gbp-suspension-checker)$/, /^\/(privacy|terms|contact)$/, /^\/(robots\.txt|sitemap\.xml|llms\.txt)$/, /^\/embed\/audit\/[\w-]+$/, /^\/api\/embed\/audit$/, /^\/api\/gmb\/review-hook\/[\w-]+$/, /^\/api\/stripe\/hook$/];

// The signed-in app's sections (folders of src/app/(app)) and the APIs. A visitor who is not signed in is sent
// to the sign-in page only for these; any other address (a mistyped or old link) gets the 404 page. Every app
// page checks the session itself too, so a section missing here still lands on sign-in, just one step later.
const APP = /^\/(account|activity|appearance|campaigns|contacts|credits|deals|extension|gmb|inbox|link-building|lists|mailboxes|replies|reply-desk|sales|settings|support|suppression|team|templates|welcome|api)(\/|$)/;

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // someone's own report domain (report.agency.com): its reports and their files, and never the app or its sign-in
  if (await isReportHost(req.headers.get("host"))) {
    const page = readDomainPath(pathname);
    if (page) return NextResponse.rewrite(new URL(page + search, req.url));
    if (pathname === "/robots.txt") return new NextResponse("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
    if (ON_REPORT_DOMAIN.test(pathname)) return NextResponse.next();
    return new NextResponse("There is no report at this address. Open the link you were sent.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  // the audit widget: other websites show it in a frame, but only the websites its owner allowed
  const widget = /^\/embed\/audit\/([\w-]+)$/.exec(pathname);
  if (widget) {
    const res = NextResponse.next();
    res.headers.set("Content-Security-Policy", await widgetCsp(widget[1]));
    return res;
  }
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  // A button pressed in a tab that was signed out elsewhere: the server action checks the session itself and
  // answers with a redirect. A redirect from here would break it: the browser shows "This page couldn't load".
  const isAction = req.method === "POST" && req.headers.has("next-action");
  if (!req.cookies.get(SESSION_COOKIE)?.value && !isAction) {
    // Visitors who are not signed in see the landing page first.
    if (pathname === "/") return NextResponse.redirect(new URL("/home", req.url));
    if (!APP.test(pathname)) return NextResponse.next();
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  // requireUser() reads this to know which page an ended session was on
  const headers = new Headers(req.headers);
  headers.set(PATH_HEADER, pathname + search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/).*)"],
};
