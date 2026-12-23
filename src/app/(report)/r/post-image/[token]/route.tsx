// The picture of a post made from a review: stars, the customer's words and first name. Public, because Google
// fetches it, but it only draws what a link signed by PitchGix says.
import { ImageResponse } from "next/og";
import { readPostImage } from "@/lib/gmb/reviews/image-link";
import type { PostImage } from "@/lib/gmb/reviews/types";
import { pngFromHtml } from "@/lib/pdf";

export const maxDuration = 60;

const W = 1200, H = 900;
const BACK = "linear-gradient(135deg, #003a78 0%, #006cd9 55%, #4f46e5 100%)";
const STAR = "m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z";
const starColor = (n: number, stars: number) => (n <= stars ? "#fbbf24" : "rgba(255,255,255,0.25)");
const sizeOf = (i: PostImage) => (i.quote.length > 130 ? 46 : i.quote.length > 80 ? 54 : 64);

/** Scripts whose letters join or reorder (Hindi, Tamil, Arabic, ...): the quick drawer below gets them wrong. */
const COMPLEX = /[\u0590-\u08ff\u0900-\u0dff\u0e00-\u109f\u1780-\u17ff\ufb1d-\ufdff\ufe70-\ufeff]/;
const FONTS = ["Noto+Sans", "Noto+Sans+Devanagari", "Noto+Sans+Bengali", "Noto+Sans+Gurmukhi", "Noto+Sans+Gujarati", "Noto+Sans+Tamil", "Noto+Sans+Telugu", "Noto+Sans+Kannada", "Noto+Sans+Malayalam", "Noto+Sans+Arabic", "Noto+Sans+Hebrew", "Noto+Sans+Thai"];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The same picture as HTML, for headless Chrome. Google Fonts sends only the scripts the text uses. */
const page = (i: PostImage) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${FONTS.map((f) => `family=${f}`).join("&")}&display=block">
<style>*{box-sizing:border-box;margin:0}body{width:${W}px;height:${H}px;padding:84px;display:flex;flex-direction:column;justify-content:space-between;background:${BACK};color:#fff;font-family:${FONTS.map((f) => `"${f.replace(/\+/g, " ")}"`).join(",")},sans-serif}svg{margin-right:12px}.q{font-size:${sizeOf(i)}px;line-height:1.45}.f{display:flex;justify-content:space-between;align-items:flex-end;border-top:2px solid rgba(255,255,255,.3);padding-top:34px;font-size:40px}.b{font-size:30px;opacity:.85;max-width:620px;text-align:right}</style>
<div>${[1, 2, 3, 4, 5].map((n) => `<svg width="68" height="68" viewBox="0 0 24 24"><path d="${STAR}" fill="${starColor(n, i.stars)}"/></svg>`).join("")}</div>
<div class="q" dir="auto">“${esc(i.quote)}”</div><div class="f"><span dir="auto">${esc(i.name)}</span><span class="b" dir="auto">${esc(i.business)}</span></div>`;

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const i = readPostImage((await params).token);
  if (!i) return new Response("Not found", { status: 404 });
  const headers = { "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable" };
  if (COMPLEX.test(i.quote + i.name + i.business)) {
    try {
      return new Response(new Blob([(await pngFromHtml(page(i), W, H)) as Uint8Array<ArrayBuffer>]), { headers: { ...headers, "content-type": "image/png" } });
    } catch (e) {
      // a wrong picture would be cached for a year and go on Google: better none, so the caller tries again
      console.error("[reviews] picture", e);
      return new Response("The picture could not be drawn. Try again.", { status: 503, headers: { "cache-control": "no-store" } });
    }
  }
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 84, background: BACK, color: "#ffffff" }}>
        <div style={{ display: "flex" }}>
          {[1, 2, 3, 4, 5].map((n) => <svg key={n} width="68" height="68" viewBox="0 0 24 24" style={{ marginRight: 12 }}><path d={STAR} fill={starColor(n, i.stars)} /></svg>)}
        </div>
        <div style={{ display: "flex", fontSize: sizeOf(i), lineHeight: 1.35, letterSpacing: "-0.01em" }}>{`“${i.quote}”`}</div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", borderTop: "2px solid rgba(255,255,255,0.3)", paddingTop: 34 }}>
          <div style={{ display: "flex", fontSize: 40 }}>{i.name}</div>
          <div style={{ display: "flex", fontSize: 30, opacity: 0.85, maxWidth: 620, textAlign: "right" }}>{i.business}</div>
        </div>
      </div>
    ),
    { width: W, height: H, headers },
  );
}
