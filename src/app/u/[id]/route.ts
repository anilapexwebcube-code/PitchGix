// Unsubscribe. GET shows a confirm button (so link scanners cannot unsubscribe people by just
// fetching the URL). POST unsubscribes - both from that button and from mail apps' one-click
// unsubscribe (RFC 8058: body "List-Unsubscribe=One-Click").
import { connection, type NextRequest } from "next/server";
import { verify } from "@/lib/crypto";
import { findMessage, unsubscribe } from "@/lib/track-events";
import { getSettings } from "@/lib/settings";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function page(title: string, body: string, status = 200) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title><style>body{font-family:system-ui,Arial,sans-serif;background:#f8fafc;color:#0f172a;display:grid;place-items:center;min-height:100vh;margin:0}
.c{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:32px;max-width:420px;text-align:center;box-shadow:0 1px 2px #0000000d}
h1{font-size:20px;margin:0 0 8px}p{color:#475569;font-size:14px;line-height:1.5}button{background:#4f46e5;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:14px;cursor:pointer}</style></head>
<body><div class="c">${body}</div></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

const reqInfo = (req: NextRequest) => ({
  ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null,
  ua: req.headers.get("user-agent") || "",
  method: req.method,
});

export async function GET(req: NextRequest, ctx: RouteContext<"/u/[id]">) {
  await connection();
  const { id } = await ctx.params;
  const s = req.nextUrl.searchParams.get("s");
  if (!verify(id, "unsub", s) || !(await findMessage(id))) return page("Link not valid", "<h1>This link is not valid</h1><p>It may have been copied incompletely.</p>", 400);
  const sender = (await getSettings()).companyName;
  return page("Unsubscribe", `<h1>Unsubscribe?</h1><p>You will not receive further emails from ${sender ? esc(sender) : "us"}.</p>
<form method="post"><input type="hidden" name="confirm" value="1"><button type="submit">Yes, unsubscribe me</button></form>`);
}

export async function POST(req: NextRequest, ctx: RouteContext<"/u/[id]">) {
  await connection();
  const { id } = await ctx.params;
  if (!verify(id, "unsub", req.nextUrl.searchParams.get("s"))) return page("Link not valid", "<h1>This link is not valid</h1>", 400);
  const form = await req.formData().catch(() => null);
  const oneClick = form?.get("List-Unsubscribe") === "One-Click";
  const email = await unsubscribe(id, reqInfo(req), oneClick ? "One-click unsubscribe from the mail app" : "Unsubscribe page");
  if (!email) return page("Link not valid", "<h1>This link is not valid</h1>", 400);
  if (oneClick) return new Response(null, { status: 200 });
  return page("Unsubscribed", `<h1>You are unsubscribed</h1><p>${esc(email)} will not receive further emails from us.</p>`);
}
