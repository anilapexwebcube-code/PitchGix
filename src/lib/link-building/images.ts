// What can be read from an uploaded image, and advice about it.
import { createHash } from "node:crypto";

const MB = 1024 * 1024;
/** The hosting takes requests of up to about 4.5 MB, so an image has to stay below that. */
export const IMAGE_MAX = 4 * MB;
export const IMAGE_TOO_LARGE = `An image can have up to ${IMAGE_MAX / MB} MB.`;

/** The type read from the file itself, not from what the browser says it is. */
export function imageType(d: Buffer): string | null {
  if (d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (d.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (d.toString("latin1", 0, 4) === "RIFF" && d.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function dimensions(d: Buffer): { width: number; height: number } | null {
  try {
    const type = imageType(d);
    if (type === "image/png") return { width: d.readUInt32BE(16), height: d.readUInt32BE(20) };
    if (type === "image/webp") {
      const form = d.toString("latin1", 12, 16);
      if (form === "VP8X") return { width: d.readUIntLE(24, 3) + 1, height: d.readUIntLE(27, 3) + 1 };
      if (form === "VP8L") { const bits = d.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
      return { width: d.readUInt16LE(26) & 0x3fff, height: d.readUInt16LE(28) & 0x3fff };
    }
    // JPEG: the size is in the "start of frame" part; every other part says how long it is
    for (let at = 2; type === "image/jpeg" && at < d.length;) {
      if (d[at] !== 0xff) return null;
      const marker = d[at + 1];
      if (marker === 0xff) { at++; continue; }
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: d.readUInt16BE(at + 7), height: d.readUInt16BE(at + 5) };
      at += 2 + d.readUInt16BE(at + 2);
    }
  } catch { /* the file ends early */ }
  return null;
}
/** Stored with the image. 0 × 0 = the size could not be read. */
export const measure = (d: Buffer) => ({ ...(dimensions(d) ?? { width: 0, height: 0 }), sha256: createHash("sha256").update(d).digest("hex") });

export type ImageFacts = { kind: "logo" | "gallery" | "link"; name: string; mime: string; size: number; width: number; height: number; alt: string; /** other images with the same content */ copies: number; /** links that use it */ links: number };
/** What to improve, most useful first. Empty = nothing to say. */
export function imageAdvice(i: ImageFacts): string[] {
  const out: string[] = [], kb = Math.round(i.size / 1024);
  if (!i.width) out.push("The width and height could not be read. The file may be damaged.");
  else if (i.kind === "logo" && Math.min(i.width, i.height) < 112) out.push(`Small for a logo (${i.width} × ${i.height}). Google asks for at least 112 × 112.`);
  else if (i.kind !== "logo" && i.width < 600) out.push(`Only ${i.width} px wide. About 1200 px looks sharp in an article.`);
  if (!i.alt.trim()) out.push("No alt text. Describe the image in a few words.");
  if (kb > 300) out.push(`Large file (${kb.toLocaleString("en")} KB). ${i.mime === "image/png" ? "JPG or WebP is usually much smaller for photos." : "Under 300 KB loads faster."}`);
  if (/^(img|dsc|image|photo|screenshot|untitled|download|whatsapp)?[\s_\-\d().]*(at)?[\s_\-\d().]*\.\w+$/i.test(i.name)) out.push("The file name says nothing about the image. Use words such as dental-clinic-austin.jpg.");
  if (i.copies) out.push(`The same image was uploaded ${i.copies + 1} times.`);
  return out;
}
