// A logo an admin uploads is drawn again as a small PNG: nothing of the original file (scripts in an SVG,
// camera data, hidden bytes) is kept or ever sent to a browser.
import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";

/** Below the 1 MB a server action accepts, so a large file gets our message and not a server error. */
export const LOGO_MAX_BYTES = 800_000;

export async function cleanLogo(input: Buffer): Promise<{ hash: string; png: string }> {
  let out: Buffer;
  try {
    const img = sharp(input, { limitInputPixels: 25_000_000, failOn: "error" }), meta = await img.metadata();
    if (!["png", "jpeg", "webp"].includes(meta.format ?? "")) throw new Error("type");
    out = await img.rotate().resize({ width: 192, height: 192, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }).toBuffer();
  } catch {
    throw new Error("This file is not a picture we can read. Use a PNG, JPG or WebP.");
  }
  return { hash: createHash("sha256").update(out).digest("hex").slice(0, 16), png: out.toString("base64") };
}
