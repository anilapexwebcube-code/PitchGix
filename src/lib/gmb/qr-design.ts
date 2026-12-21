// Draws a review QR code with custom colours and a logo. PNG, SVG and PDF all use the same layout.
import QRCode from "qrcode";

export type QrDesign = { foreground: string; background: string; logoScale: number };
/** The logo, already converted to PNG. `jpeg` holds the same picture on the QR background, for the PDF. */
export type QrLogo = { dataUrl: string; width: number; height: number };

export const DEFAULT_QR_DESIGN: QrDesign = { foreground: "#102a1c", background: "#ffffff", logoScale: 0.2 };
// Error correction level H restores about 30% of the code. At the largest size the logo and its border hide about 9%.
export const MIN_LOGO_SCALE = 0.14;
export const MAX_LOGO_SCALE = 0.24;
export const QR_PNG_SIZE = 1200;
const QUIET_ZONE = 4; // The QR standard asks for an empty border of four modules.

type Run = { x: number; y: number; width: number };
type Box = { x: number; y: number; width: number; height: number };
export type QrLayout = { size: number; runs: Run[]; logoArea: Box | null; logo: Box | null };

export function isHexColor(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value);
}

function rgb(hex: string) {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
}

function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export type QrContrast = "good" | "weak" | "inverted" | "unreadable";

/** Scanners need dark modules on a light background with a clear difference between the two. */
export function qrContrast({ foreground, background }: Pick<QrDesign, "foreground" | "background">): QrContrast {
  const dark = luminance(foreground);
  const light = luminance(background);
  const ratio = (Math.max(dark, light) + 0.05) / (Math.min(dark, light) + 0.05);
  if (ratio < 2.5) return "unreadable";
  if (dark > light) return "inverted";
  return ratio < 4.5 ? "weak" : "good";
}

export function qrLayout(content: string, design: QrDesign, logo: Pick<QrLogo, "width" | "height"> | null): QrLayout {
  const { modules } = QRCode.create(content, { errorCorrectionLevel: "H" });
  const size = modules.size + QUIET_ZONE * 2;

  let logoArea: Box | null = null;
  let logoBox: Box | null = null;
  if (logo && logo.width > 0 && logo.height > 0) {
    const longest = modules.size * Math.min(MAX_LOGO_SCALE, Math.max(MIN_LOGO_SCALE, design.logoScale));
    const ratio = longest / Math.max(logo.width, logo.height);
    const width = logo.width * ratio;
    const height = logo.height * ratio;
    logoBox = { x: (size - width) / 2, y: (size - height) / 2, width, height };
    // Clear whole modules around the logo, so no module is cut in half.
    const left = Math.floor(logoBox.x - 0.5);
    const top = Math.floor(logoBox.y - 0.5);
    logoArea = { x: left, y: top, width: size - left * 2, height: size - top * 2 };
  }

  const isDark = (x: number, y: number) => {
    const column = x - QUIET_ZONE;
    const row = y - QUIET_ZONE;
    if (column < 0 || column >= modules.size) return false;
    if (logoArea && x >= logoArea.x && x < logoArea.x + logoArea.width && y >= logoArea.y && y < logoArea.y + logoArea.height) return false;
    return Boolean(modules.get(row, column));
  };
  const runs: Run[] = [];
  for (let y = QUIET_ZONE; y < size - QUIET_ZONE; y++) {
    for (let x = QUIET_ZONE; x < size - QUIET_ZONE; x++) {
      if (!isDark(x, y)) continue;
      const start = x;
      while (isDark(x + 1, y)) x++;
      runs.push({ x: start, y, width: x - start + 1 });
    }
  }
  return { size, runs, logoArea, logo: logoBox };
}

const round = (value: number) => Number(value.toFixed(3));

export function qrSvg(content: string, design: QrDesign, logo: QrLogo | null) {
  const layout = qrLayout(content, design, logo);
  const path = layout.runs.map(({ x, y, width }) => `M${x} ${y}h${width}v1h-${width}z`).join("");
  const image = logo && layout.logo
    ? `<image href="${logo.dataUrl}" x="${round(layout.logo.x)}" y="${round(layout.logo.y)}" width="${round(layout.logo.width)}" height="${round(layout.logo.height)}"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${QR_PNG_SIZE}" height="${QR_PNG_SIZE}" viewBox="0 0 ${layout.size} ${layout.size}" role="img" aria-label="Google review QR code">`
    + `<rect width="${layout.size}" height="${layout.size}" fill="${design.background}"/>`
    + `<path fill="${design.foreground}" shape-rendering="crispEdges" d="${path}"/>${image}</svg>`;
}

const PDF_PAGE = 288; // 4 × 4 inches. The code is vector, so it can be scaled to any print size.

/** Builds a one-page PDF. The QR code is drawn as vectors; only the logo is an image (baseline JPEG). */
export function qrPdf(content: string, design: QrDesign, logo: { jpeg: Uint8Array; width: number; height: number } | null) {
  const layout = qrLayout(content, design, logo);
  const scale = PDF_PAGE / layout.size;
  const fill = (hex: string) => `${rgb(hex).map(round).join(" ")} rg`;
  const drawing = [
    `${fill(design.background)} 0 0 ${PDF_PAGE} ${PDF_PAGE} re f`,
    // PDF pages start at the bottom left, so the drawing is flipped to count down from the top.
    `q ${round(scale)} 0 0 ${-round(scale)} 0 ${PDF_PAGE} cm ${fill(design.foreground)}`,
    ...layout.runs.map(({ x, y, width }) => `${x} ${y} ${width} 1 re`),
    "f Q",
    ...(logo && layout.logo
      ? [`q ${round(layout.logo.width * scale)} 0 0 ${round(layout.logo.height * scale)} ${round(layout.logo.x * scale)} ${round(PDF_PAGE - (layout.logo.y + layout.logo.height) * scale)} cm /Logo Do Q`]
      : []),
  ].join("\n");

  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const write = (value: string | Uint8Array) => {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: string, stream?: string | Uint8Array) => {
    offsets.push(length);
    write(`${offsets.length} 0 obj\n${body}\n`);
    if (stream !== undefined) {
      write("stream\n");
      write(stream);
      write("\nendstream\n");
    }
    write("endobj\n");
  };

  write("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE} ${PDF_PAGE}] /Contents 4 0 R /Resources << ${logo ? "/XObject << /Logo 5 0 R >> " : ""}>> >>`);
  object(`<< /Length ${encoder.encode(drawing).length} >>`, drawing);
  if (logo) {
    object(`<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.jpeg.length} >>`, logo.jpeg);
  }
  const xref = length;
  write(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`);
  write(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const pdf = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    pdf.set(part, offset);
    offset += part.length;
  }
  return pdf;
}

/** "Joe's Café, Leeds" → "joes-cafe-leeds-google-review-qr-code.png" */
export function qrFileName(businessName: string, extension: "png" | "svg" | "pdf") {
  const slug = businessName.normalize("NFKD").replace(/[̀-ͯ'’]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
  return `${slug ? `${slug}-` : ""}google-review-qr-code.${extension}`;
}
