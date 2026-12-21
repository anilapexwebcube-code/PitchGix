"use client";

import Image from "next/image";
import { useRef, useState, type ChangeEvent } from "react";
import { Icon } from "@/components/icons";
import {
  DEFAULT_QR_DESIGN,
  isHexColor,
  MAX_LOGO_SCALE,
  MIN_LOGO_SCALE,
  QR_PNG_SIZE,
  qrContrast,
  qrLayout,
  qrPdf,
  type QrDesign,
  type QrLogo,
} from "@/lib/gmb/qr-design";

const MAX_LOGO_BYTES = 2 * 1_024 * 1_024;
const MAX_LOGO_PIXELS = 512;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The image could not be read."));
    image.src = src;
  });
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas isn’t available.");
  return { canvas, context };
}

/** Redraws the upload as a small PNG. This also drops any script or metadata inside the original file. */
async function readLogo(file: File): Promise<QrLogo> {
  const source = URL.createObjectURL(file);
  try {
    const image = await loadImage(source);
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("The image has no size.");
    const isVector = file.type === "image/svg+xml";
    const fit = MAX_LOGO_PIXELS / Math.max(image.naturalWidth, image.naturalHeight);
    const scale = isVector ? fit : Math.min(1, fit);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const { canvas, context } = createCanvas(width, height);
    context.drawImage(image, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL("image/png"), width, height };
  } finally {
    URL.revokeObjectURL(source);
  }
}

export async function renderQrPng(content: string, design: QrDesign, logo: QrLogo | null) {
  const layout = qrLayout(content, design, logo);
  const { canvas, context } = createCanvas(QR_PNG_SIZE, QR_PNG_SIZE);
  const scale = QR_PNG_SIZE / layout.size;
  const pixel = (value: number) => Math.round(value * scale);
  context.fillStyle = design.background;
  context.fillRect(0, 0, QR_PNG_SIZE, QR_PNG_SIZE);
  context.fillStyle = design.foreground;
  for (const { x, y, width } of layout.runs) {
    context.fillRect(pixel(x), pixel(y), pixel(x + width) - pixel(x), pixel(y + 1) - pixel(y));
  }
  if (logo && layout.logo) {
    const image = await loadImage(logo.dataUrl);
    context.drawImage(image, layout.logo.x * scale, layout.logo.y * scale, layout.logo.width * scale, layout.logo.height * scale);
  }
  return canvas.toDataURL("image/png");
}

export function dataUrlToBytes(dataUrl: string) {
  return Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (char) => char.charCodeAt(0));
}

export async function renderQrPdf(content: string, design: QrDesign, logo: QrLogo | null) {
  if (!logo) return qrPdf(content, design, null);
  const { canvas, context } = createCanvas(logo.width, logo.height);
  context.fillStyle = design.background; // JPEG has no transparency.
  context.fillRect(0, 0, logo.width, logo.height);
  context.drawImage(await loadImage(logo.dataUrl), 0, 0);
  return qrPdf(content, design, { jpeg: dataUrlToBytes(canvas.toDataURL("image/jpeg", 0.92)), width: logo.width, height: logo.height });
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && !isHexColor(draft);
  return (
    <div>
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <div className="mt-1.5 flex items-center gap-2">
        <input type="color" value={value} aria-label={`${label}: colour picker`}
          onChange={(event) => { setDraft(null); onChange(event.target.value); }}
          className="size-10 shrink-0 cursor-pointer rounded-xl border border-slate-300 bg-surface p-1" />
        <input type="text" value={draft ?? value} maxLength={7} spellCheck={false} aria-label={`${label}: hex code`} aria-invalid={invalid}
          onChange={(event) => {
            const typed = event.target.value.trim();
            const next = typed && !typed.startsWith("#") ? `#${typed}` : typed;
            const valid = isHexColor(next);
            setDraft(valid ? null : next); // Keep half-typed codes in the box without applying them.
            if (valid) onChange(next.toLowerCase());
          }}
          onBlur={() => setDraft(null)}
          className="block h-10 w-full min-w-0 rounded-xl border border-slate-300 bg-surface px-3 font-mono text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-100 aria-invalid:border-red-300" />
      </div>
    </div>
  );
}

const CONTRAST_MESSAGES = {
  weak: "These colours are close to each other, so some phones may struggle to scan the code. Use a darker code colour or a lighter background.",
  inverted: "Many phones can’t scan a light code on a dark background. Make the code colour the darker one to download it.",
  unreadable: "Phones can’t tell these colours apart. Use a much darker code colour or a lighter background to download it.",
};

type QrCustomizerProps = {
  design: QrDesign;
  logo: QrLogo | null;
  onDesignChange: (design: QrDesign) => void;
  onLogoChange: (logo: QrLogo | null) => void;
};

export function QrCustomizer({ design, logo, onDesignChange, onLogoChange }: QrCustomizerProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const contrast = qrContrast(design);

  async function handleLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // Lets the same file be chosen again.
    if (!file) return;
    setLogoError(null);
    if (!LOGO_TYPES.includes(file.type)) {
      setLogoError("Use a PNG, JPG, WebP, or SVG file for the logo.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoError("That logo is larger than 2 MB. Choose a smaller file.");
      return;
    }
    try {
      onLogoChange(await readLogo(file));
    } catch {
      setLogoError("That image couldn’t be opened. It may be damaged. Try a PNG or JPG version.");
    }
  }

  function reset() {
    setLogoError(null);
    onDesignChange(DEFAULT_QR_DESIGN);
    onLogoChange(null);
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm sm:p-6" aria-labelledby="qr-design-title">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Make it yours</p>
          <h2 id="qr-design-title" className="mt-1 text-xl font-bold text-slate-900">Customise the QR code</h2>
          <p className="mt-1 text-sm text-slate-500">Changes show in the QR code, every download, and the review card.</p>
        </div>
        <button type="button" onClick={reset}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
          <Icon name="refresh" size={15} />
          Reset design
        </button>
      </div>
      <div className="grid items-start gap-5 md:grid-cols-3">
        <ColorField label="Code colour" value={design.foreground} onChange={(foreground) => onDesignChange({ ...design, foreground })} />
        <ColorField label="Background colour" value={design.background} onChange={(background) => onDesignChange({ ...design, background })} />
        <div>
          <p className="text-sm font-medium text-slate-700">Logo <span className="font-normal text-slate-500">(optional)</span></p>
          <div className="mt-1.5 flex items-center gap-2">
            {logo && (
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white p-1">
                <Image src={logo.dataUrl} alt="Your logo" width={32} height={32} unoptimized className="max-h-8 w-auto object-contain" />
              </span>
            )}
            <button type="button" onClick={() => fileInput.current?.click()}
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-surface px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
              <Icon name="plus" size={16} />
              {logo ? "Change logo" : "Add logo"}
            </button>
            {logo && (
              <button type="button" onClick={() => onLogoChange(null)} aria-label="Remove logo"
                className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-300 text-slate-600 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
                <Icon name="x" size={16} />
              </button>
            )}
          </div>
          <input ref={fileInput} type="file" accept={LOGO_TYPES.join(",")} onChange={handleLogo} className="hidden" aria-label="Logo file" />
          {logo ? (
            <label className="mt-3 block text-xs font-medium text-slate-600">
              Logo size
              <input type="range" min={MIN_LOGO_SCALE} max={MAX_LOGO_SCALE} step={0.01} value={design.logoScale}
                onChange={(event) => onDesignChange({ ...design, logoScale: Number(event.target.value) })}
                className="mt-1.5 block w-full accent-brand-600" />
            </label>
          ) : (
            <p className="mt-2 text-xs leading-5 text-slate-500">PNG, JPG, WebP, or SVG up to 2 MB. It stays in your browser.</p>
          )}
        </div>
      </div>
      {logoError && <p role="alert" className="mt-4 text-sm text-red-700">{logoError}</p>}
      {contrast !== "good" && (
        <p role="status" className={`mt-4 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm ${contrast === "weak" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-red-200 bg-red-50 text-red-700"}`}>
          <Icon name="alert" size={17} className="mt-0.5 shrink-0" />
          <span>{CONTRAST_MESSAGES[contrast]}</span>
        </p>
      )}
      <p className="mt-4 text-xs leading-5 text-slate-500">
        Scan the finished code with your phone before you print it, especially with a logo or custom colours.
      </p>
    </section>
  );
}
