// A logo an admin uploads is drawn again as a small PNG: nothing of the original file (scripts in an SVG,
// camera data, hidden bytes) is kept or ever sent to a browser.
import "server-only";
import { createHash } from "node:crypto";
import sharp, { type ResizeOptions } from "sharp";

/** Below the 1 MB a server action accepts, so a large file gets our message and not a server error. */
export const LOGO_MAX_BYTES = 800_000;

/** Draws an uploaded picture again as a PNG of the given size. */
export async function redrawPng(input: Buffer, size: ResizeOptions) {
  try {
    const img = sharp(input, { limitInputPixels: 25_000_000, failOn: "error" }), meta = await img.metadata();
    if (!["png", "jpeg", "webp"].includes(meta.format ?? "")) throw new Error("type");
    return await img.rotate().resize(size).png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true });
  } catch {
    throw new Error("This file is not a picture we can read. Use a PNG, JPG or WebP.");
  }
}

/** An uploaded report logo. It is read by a route of its own, which takes more than a server action does. */
export const REPORT_LOGO_MAX_BYTES = 2_000_000;

/**
 * Draws a report logo again as a PNG inside the box. An SVG is drawn at the size it is needed, so a small one stays
 * sharp; what a drawing could do besides (scripts, links, outside files) is not in the picture that comes out.
 */
export async function redrawLogo(input: Buffer, width: number, height: number) {
  const head = input.subarray(0, 4096).toString("utf8");
  if (!/<svg[\s>]/i.test(head) || !/^\s*(\ufeff)?\s*</.test(head)) return redrawPng(input, { width, height, fit: "inside", withoutEnlargement: true });
  try {
    // entities can make a small file unfold into a huge one
    if (/<!ENTITY/i.test(input.toString("utf8"))) throw new Error("entity");
    const meta = await sharp(input, { limitInputPixels: 25_000_000 }).metadata();
    if (meta.format !== "svg" || !meta.width || !meta.height) throw new Error("type");
    const density = Math.min(2400, Math.max(1, 72 * Math.min(width / meta.width, height / meta.height)));
    return await sharp(input, { limitInputPixels: 25_000_000, density }).resize({ width, height, fit: "inside" }).png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true });
  } catch {
    throw new Error("This SVG could not be drawn. Save it again as a plain SVG or a PNG.");
  }
}

export async function cleanLogo(input: Buffer): Promise<{ hash: string; png: string }> {
  const { data: out } = await redrawPng(input, { width: 192, height: 192, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } });
  return { hash: createHash("sha256").update(out).digest("hex").slice(0, 16), png: out.toString("base64") };
}
