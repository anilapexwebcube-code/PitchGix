import { readLogo } from "@/lib/look/store";

// The workspace logo. Open to everyone: the sign-in page shows it. Always a PNG we drew ourselves (src/lib/look/logo.ts).
export async function GET() {
  const png = await readLogo();
  if (!png) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Security-Policy": "default-src 'none'",
      // the address carries the picture's fingerprint (?v=), so a new logo has a new address
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
