// The look of the app: what an admin can choose, and the CSS variables made from those choices.
// Safe to import from client components. Every value that reaches the page's <style> is made here from a
// fixed list or from a checked #rrggbb colour, never from free text (see lookCss).

export const STYLES = { sorbet: "Sorbet", classic: "Classic" } as const;
export const RADII = { none: 0, subtle: 4, soft: 7, round: 10, extra: 13, pill: 16 } as const;
export const ACCENTS = {
  pitchgix: { label: "PitchGix blue", hex: "#006cd9" },
  blue: { label: "Blue", hex: "#155dfc" },
  violet: { label: "Violet", hex: "#7f22fe" },
  mint: { label: "Mint", hex: "#52e9b2" },
  green: { label: "Green", hex: "#009966" },
  orange: { label: "Orange", hex: "#fe9a00" },
  red: { label: "Red", hex: "#ec003f" },
} as const;
/** The tint of greys. `h`: hue, `lo` and `hi`: how much colour the light and the dark greys carry. */
export const BASES = {
  warm: { label: "Warm", h: 78, lo: 0.009, hi: 0.022 },
  stone: { label: "Stone", h: 62, lo: 0.003, hi: 0.012 },
  zinc: { label: "Zinc", h: 286, lo: 0.002, hi: 0.014 },
  slate: { label: "Slate", h: 257, lo: 0.009, hi: 0.042 },
  mauve: { label: "Mauve", h: 322, lo: 0.006, hi: 0.022 },
  olive: { label: "Olive", h: 122, lo: 0.007, hi: 0.014 },
} as const;
export const FONTS = {
  nunito: { label: "Nunito", css: "var(--font-nunito)" },
  geist: { label: "Geist", css: "var(--font-geist-sans)" },
  inter: { label: "Inter", css: "var(--font-inter)" },
  manrope: { label: "Manrope", css: "var(--font-manrope)" },
  plex: { label: "IBM Plex", css: "var(--font-plex)" },
  literata: { label: "Literata", css: "var(--font-literata)" },
} as const;
export const TEXT_SIZES = { small: { label: "Small", pct: 93.75 }, normal: { label: "Normal", pct: 100 }, large: { label: "Large", pct: 109.375 } } as const;
export const SPACINGS = { compact: { label: "Compact", rem: 0.23 }, normal: { label: "Normal", rem: 0.25 }, roomy: { label: "Roomy", rem: 0.27 } } as const;
export const SIDEBARS = { light: "Light", dark: "Dark", accent: "Accent" } as const;

export type Look = {
  name: string;
  style: keyof typeof STYLES;
  radius: keyof typeof RADII;
  /** a key of ACCENTS, or a colour of your own as #rrggbb */
  accent: string;
  base: keyof typeof BASES;
  font: keyof typeof FONTS;
  text: keyof typeof TEXT_SIZES;
  spacing: keyof typeof SPACINGS;
  sidebar: keyof typeof SIDEBARS;
  /** the side menu's own colours as #rrggbb; "" = made from `sidebar` */
  sideBg: string;
  sideText: string;
  sideOn: string;
};

/** No colours of its own for the side menu. */
export const AUTO_SIDE = { sideBg: "", sideText: "", sideOn: "" };
/** How many themes there are to choose from. */
export const THEME_COUNT = 3;
export const DEFAULT_THEMES: Look[] = [
  { name: "Sorbet", style: "sorbet", radius: "round", accent: "blue", base: "olive", font: "nunito", text: "normal", spacing: "normal", sidebar: "light", ...AUTO_SIDE },
  { name: "Classic", style: "classic", radius: "round", accent: "pitchgix", base: "slate", font: "geist", text: "normal", spacing: "normal", sidebar: "dark", ...AUTO_SIDE },
  { name: "Grape", style: "sorbet", radius: "extra", accent: "violet", base: "mauve", font: "manrope", text: "normal", spacing: "normal", sidebar: "accent", ...AUTO_SIDE },
];

export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s);
export const isAccent = (s: string) => Object.hasOwn(ACCENTS, s) || isHex(s);
export const isSideColour = (s: string) => s === "" || isHex(s);
export const accentHex = (s: string): string => (Object.hasOwn(ACCENTS, s) ? ACCENTS[s as keyof typeof ACCENTS].hex : isHex(s) ? s.toLowerCase() : ACCENTS.blue.hex);

// ---------- colour math (OKLCH: equal steps of lightness look equal) ----------

type Lch = { l: number; c: number; h: number };
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const rgbOf = (hex: string) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));

export function hexToLch(hex: string): Lch {
  const [r, g, b] = rgbOf(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, bb), h: (Math.atan2(bb, a) * 180) / Math.PI };
}

function lchToRgb({ l, c, h }: Lch) {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
}

/** The nearest colour a screen can show: colour is taken out until it fits, lightness and hue stay. */
export function lch(l: number, c: number, h: number): string {
  let rgb = lchToRgb({ l, c, h });
  for (let i = 0; i < 40 && rgb.some((v) => v < -0.0005 || v > 1.0005); i++) { c *= 0.93; rgb = lchToRgb({ l, c, h }); }
  return "#" + rgb.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, "0")).join("");
}

const luminance = (hex: string) => { const [r, g, b] = rgbOf(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG contrast: 4.5 is the least for normal text. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Starts at lightness `l` and moves (down on light, up on dark backgrounds) until the text reads on every background. */
function readable(l: number, c: number, h: number, on: string[], ratio: number, step: -1 | 1): string {
  let hex = lch(l, c, h);
  for (let i = 0; i < 100 && on.some((b) => contrast(hex, b) < ratio) && l > 0.02 && l < 0.99; i++) { l += step * 0.01; hex = lch(l, c, h); }
  return hex;
}

const alpha = (hex: string, a: number) => `rgb(${parseInt(hex.slice(1, 3), 16)} ${parseInt(hex.slice(3, 5), 16)} ${parseInt(hex.slice(5, 7), 16)} / ${a})`;

// ---------- the variables ----------

export type Vars = Record<`--${string}`, string>;

/** The greys and surfaces the app was designed with: Classic style on Slate. The same values as in globals.css (a test compares them). */
const SLATE_CLASSIC: Record<"light" | "dark", Vars> = {
  light: {
    "--pgx-canvas": "#eceff5", "--pgx-surface": "#ffffff", "--pgx-surface-2": "#f5f7fe", "--pgx-line": "#d5dce9", "--pgx-card-border": "#c3cde1",
    "--pgx-thead": "#e7eef9", "--pgx-thead-fg": "#334a6b", "--pgx-ink": "#0f172a", "--pgx-ink-fg": "#ffffff", "--pgx-track": "#eef1f6", "--pgx-grid": "#e2e8f0", "--pgx-axis": "#64748b",
    "--color-slate-50": "#f8fafc", "--color-slate-100": "#f1f5f9", "--color-slate-200": "#e2e8f0", "--color-slate-300": "#cbd5e1", "--color-slate-400": "#94a3b8", "--color-slate-500": "#64748b",
    "--color-slate-600": "#475569", "--color-slate-700": "#334155", "--color-slate-800": "#1e293b", "--color-slate-900": "#0f172a", "--color-slate-950": "#020617",
  },
  dark: {
    "--pgx-canvas": "#07080c", "--pgx-surface": "#0f1218", "--pgx-surface-2": "#141927", "--pgx-line": "#2a3349", "--pgx-card-border": "#323c58",
    "--pgx-thead": "#151d2c", "--pgx-thead-fg": "#a9bad3", "--pgx-ink": "#e2e8f0", "--pgx-ink-fg": "#0f1218", "--pgx-track": "#1c2230", "--pgx-grid": "#1e2430", "--pgx-axis": "#8391a7",
    "--color-slate-50": "#0c0f14", "--color-slate-100": "#161b26", "--color-slate-200": "#1e2430", "--color-slate-300": "#2a3140", "--color-slate-400": "#7d8ba0", "--color-slate-500": "#8391a7",
    "--color-slate-600": "#a3b1c6", "--color-slate-700": "#c3cddb", "--color-slate-800": "#dbe2ec", "--color-slate-900": "#e2e8f0", "--color-slate-950": "#f1f5f9",
  },
};

function greys(look: Look, dark: boolean): Vars {
  if (look.style === "classic" && look.base === "slate") return SLATE_CLASSIC[dark ? "dark" : "light"];
  const { h, lo, hi } = BASES[look.base], sorbet = look.style === "sorbet";
  if (dark) {
    const c = Math.min(hi * 0.6, 0.016), g = (l: number) => lch(l, c, h);
    const surface = g(0.185), canvas = g(0.135), text = (l: number, r: number) => readable(l, c, h, [surface, g(0.22)], r, 1);
    return {
      "--pgx-canvas": canvas, "--pgx-surface": surface, "--pgx-surface-2": g(0.215), "--pgx-line": g(0.33), "--pgx-card-border": g(0.38),
      "--pgx-thead": g(0.235), "--pgx-thead-fg": g(0.79), "--pgx-ink": g(0.93), "--pgx-ink-fg": surface, "--pgx-track": g(0.265), "--pgx-grid": g(0.28), "--pgx-axis": text(0.66, 4.6),
      "--color-slate-50": g(0.17), "--color-slate-100": g(0.22), "--color-slate-200": g(0.265), "--color-slate-300": g(0.33), "--color-slate-400": g(0.63), "--color-slate-500": text(0.66, 4.6),
      "--color-slate-600": g(0.76), "--color-slate-700": g(0.85), "--color-slate-800": g(0.91), "--color-slate-900": g(0.93), "--color-slate-950": g(0.97),
    };
  }
  const pale = (l: number) => lch(l, lo, h), deep = (l: number) => lch(l, hi, h);
  const canvas = pale(sorbet ? 0.97 : 0.955), quiet = readable(0.55, hi, h, [canvas, pale(0.955)], 4.6, -1);
  return {
    "--pgx-canvas": canvas, "--pgx-surface": "#ffffff", "--pgx-surface-2": pale(0.98), "--pgx-line": pale(0.89), "--pgx-card-border": lch(sorbet ? 0.85 : 0.835, lo * 1.6, h),
    "--pgx-thead": pale(0.95), "--pgx-thead-fg": deep(0.4), "--pgx-ink": deep(0.2), "--pgx-ink-fg": "#ffffff", "--pgx-track": pale(0.95), "--pgx-grid": pale(0.92), "--pgx-axis": quiet,
    "--color-slate-50": pale(0.98), "--color-slate-100": pale(0.955), "--color-slate-200": pale(0.915), "--color-slate-300": lch(0.85, lo * 1.4, h), "--color-slate-400": deep(0.68), "--color-slate-500": quiet,
    "--color-slate-600": deep(0.44), "--color-slate-700": deep(0.36), "--color-slate-800": deep(0.27), "--color-slate-900": deep(0.2), "--color-slate-950": deep(0.14),
  };
}

/** The button colour: the accent itself, a little deeper when white text needs it, or with dark text when the accent is bright. */
function button(hex: string) {
  const { l, c, h } = hexToLch(hex);
  if (contrast(hex, "#ffffff") < 3) return { bg: hex, hover: lch(Math.min(0.96, l + 0.035), c, h), fg: lch(0.2, Math.min(c, 0.04), h) };
  let k = l, bg = hex;
  while (contrast(bg, "#ffffff") < 4.5 && k > 0.05) { k -= 0.01; bg = lch(k, c, h); }
  return { bg, hover: lch(k - 0.07, c, h), fg: "#ffffff" };
}

const BLUE_CLASSIC: Record<"light" | "dark", Vars> = {
  light: {
    "--color-brand-50": "#eff6ff", "--color-brand-100": "#dbeafe", "--color-brand-200": "#bfdbfe", "--color-brand-300": "#93c5fd", "--color-brand-400": "#60a5fa", "--color-brand-500": "#3b82f6", "--color-brand-600": "#006cd9", "--color-brand-700": "#0057b0", "--color-brand-800": "#004690",
    "--pgx-btn": "#006cd9", "--pgx-btn-hover": "#0057b0", "--pgx-btn-fg": "#ffffff", "--pgx-selected": "#eef5ff", "--pgx-chart": "#006cd9", "--pgx-kpi-border": "#8a9fd6", "--pgx-lift-border": "#c7d7f2",
    "--pgx-grad-1": "#006cd9", "--pgx-grad-2": "#6d28d9", "--pgx-grad-3": "#0284c7", "--pgx-shine": "#8cc4ff",
    "--pgx-sky-1": "#2f7bff", "--pgx-sky-2": "#818cf8", "--pgx-sky-3": "#38bdf8", "--pgx-glow-1": "#bfdbfe", "--pgx-glow-2": "#60a5fa",
  },
  dark: {
    "--color-brand-50": "#13213a", "--color-brand-100": "#1a2d4d", "--color-brand-200": "#234069", "--color-brand-300": "#93c5fd", "--color-brand-400": "#60a5fa", "--color-brand-500": "#3b8cff", "--color-brand-600": "#5a9dff", "--color-brand-700": "#6ea8ff", "--color-brand-800": "#9cc3ff",
    "--pgx-btn": "#1d6ee0", "--pgx-btn-hover": "#2b7cf0", "--pgx-btn-fg": "#ffffff", "--pgx-selected": "#13213a", "--pgx-chart": "#3b8cff", "--pgx-kpi-border": "#293a69", "--pgx-lift-border": "#2f6fd6",
    "--pgx-grad-1": "#5a9dff", "--pgx-grad-2": "#a78bfa", "--pgx-grad-3": "#38bdf8", "--pgx-shine": "#ffffff",
    "--pgx-sky-1": "#1d4ed8", "--pgx-sky-2": "#5a9dff", "--pgx-sky-3": "#7c3aed", "--pgx-glow-1": "#bfdbfe", "--pgx-glow-2": "#60a5fa",
  },
};

function accents(look: Look, dark: boolean, g: Vars): Vars {
  if (look.accent === "pitchgix") return BLUE_CLASSIC[dark ? "dark" : "light"];
  const hex = accentHex(look.accent), { c, h } = hexToLch(hex), b = button(hex), sorbet = look.style === "sorbet";
  const glow = { "--pgx-glow-1": lch(0.92, c * 0.3, h), "--pgx-glow-2": lch(0.76, c * 0.7, h) };
  if (dark) {
    const t50 = lch(0.255, c * 0.28, h), on = [g["--pgx-surface"], g["--color-slate-100"], t50], text = (l: number, k: number, r: number) => readable(l, c * k, h, on, r, 1);
    return {
      "--color-brand-50": t50, "--color-brand-100": lch(0.31, c * 0.36, h), "--color-brand-200": lch(0.39, c * 0.45, h), "--color-brand-300": lch(0.81, c * 0.42, h), "--color-brand-400": lch(0.74, c * 0.62, h),
      "--color-brand-500": lch(0.67, c * 0.85, h), "--color-brand-600": text(0.72, 0.7, 4.6), "--color-brand-700": text(0.77, 0.58, 5.5), "--color-brand-800": lch(0.85, c * 0.4, h),
      "--pgx-btn": b.bg, "--pgx-btn-hover": b.hover, "--pgx-btn-fg": b.fg, "--pgx-selected": t50, "--pgx-chart": lch(0.68, c * 0.9, h), "--pgx-kpi-border": lch(0.42, c * 0.4, h), "--pgx-lift-border": lch(0.56, c * 0.7, h),
      "--pgx-grad-1": text(0.72, 0.7, 4.6), "--pgx-grad-2": readable(0.74, 0.14, h + 40, on, 4.6, 1), "--pgx-grad-3": readable(0.76, 0.13, h - 40, on, 4.6, 1), "--pgx-shine": "#ffffff",
      "--pgx-sky-1": lch(0.48, c, h), "--pgx-sky-2": lch(0.68, c * 0.85, h), "--pgx-sky-3": lch(0.52, c * 0.9, h + 40), ...glow,
    };
  }
  const t50 = lch(0.972, c * 0.07, h), on = ["#ffffff", g["--pgx-canvas"], g["--color-slate-100"], t50], text = (l: number, r: number) => readable(l, c, h, on, r, -1);
  return {
    "--color-brand-50": t50, "--color-brand-100": lch(0.935, c * 0.15, h), "--color-brand-200": lch(0.885, c * 0.26, h), "--color-brand-300": lch(0.81, c * 0.45, h), "--color-brand-400": lch(0.71, c * 0.72, h),
    "--color-brand-500": text(0.62, 3), "--color-brand-600": text(0.55, 4.6), "--color-brand-700": text(0.47, 6), "--color-brand-800": text(0.4, 7.5),
    "--pgx-btn": b.bg, "--pgx-btn-hover": b.hover, "--pgx-btn-fg": b.fg, "--pgx-selected": sorbet ? lch(0.935, c * 0.15, h) : t50, "--pgx-chart": text(0.6, 3), "--pgx-kpi-border": lch(0.75, c * 0.35, h), "--pgx-lift-border": lch(0.86, c * 0.25, h),
    "--pgx-grad-1": text(0.55, 4.6), "--pgx-grad-2": readable(0.5, 0.2, h + 40, on, 4.6, -1), "--pgx-grad-3": readable(0.55, 0.15, h - 40, on, 4.6, -1), "--pgx-shine": lch(0.82, c * 0.5, h),
    "--pgx-sky-1": lch(0.64, c, h), "--pgx-sky-2": lch(0.7, c * 0.75, h + 30), "--pgx-sky-3": lch(0.78, c * 0.65, h - 35), ...glow,
  };
}

/** White or black, whichever reads on `bg`: one of the two always reaches 4.5. */
const inkOn = (bg: string) => (contrast("#ffffff", bg) >= 4.5 ? "#ffffff" : "#000000");
/** The colour itself where it reads on `bg`, else its nearest shade that does, else white or black. */
function legible({ l, c, h }: Lch, bg: string, ratio: number): string {
  const hex = readable(l, c, h, [bg], ratio, inkOn(bg) === "#ffffff" ? 1 : -1);
  return contrast(hex, bg) >= ratio ? hex : inkOn(bg);
}
/** A colour picked in light mode, for dark mode: anything lighter than `max` becomes its deep shade. */
function night(hex: string, max: number, to: number): string {
  const { l, c, h } = hexToLch(hex);
  return l > max ? lch(to, c * 0.55, h) : hex;
}
/** `rgb(r g b / a)` laid over a background, as the #rrggbb it looks like. */
export function flat(colour: string, over: string): string {
  const m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(colour);
  if (!m) return colour;
  return "#" + [1, 2, 3].map((i) => Math.round(Number(m[i]) * Number(m[4]) + parseInt(over.slice(i * 2 - 1, i * 2 + 1), 16) * (1 - Number(m[4]))).toString(16).padStart(2, "0")).join("");
}

/** The side menu: made from Light, Dark or Accent, then the admin's own colours over it. Its text always stays readable. */
function sidebar(look: Look, dark: boolean, g: Vars, a: Vars): Vars {
  const v = sidebarPreset(look, dark, g, a), own = (s: string) => (isHex(s) ? s.toLowerCase() : "");
  const pickBg = own(look.sideBg), pickText = own(look.sideText), pickOn = own(look.sideOn), accent = hexToLch(accentHex(look.accent));
  const bg = pickBg ? (dark ? night(pickBg, 0.32, 0.22) : pickBg) : v["--pgx-side-bg"], ink = inkOn(bg), light = ink === "#ffffff";
  if (pickBg) {
    const { l, c, h } = hexToLch(bg), on = lch(l + (light && l < 0.42 ? 0.1 : -0.09), c, h);
    Object.assign(v, {
      "--pgx-side-bg": bg, "--pgx-side-line": lch(l + (light && l < 0.42 ? 0.08 : -0.09), c, h),
      "--pgx-side-fg": legible({ l: light ? 0.98 : 0.2, c: Math.min(c, 0.03), h }, bg, 7), "--pgx-side-muted": legible({ l: light ? 0.84 : 0.42, c: Math.min(c * 0.3, 0.04), h }, bg, 5.2),
      "--pgx-side-hover": alpha(ink, 0.08), "--pgx-side-branch": alpha(ink, 0.24), "--pgx-side-on": on, "--pgx-side-on-fg": inkOn(on), "--pgx-side-on-icon": inkOn(on),
      "--pgx-side-name": legible({ l: light ? 0.82 : 0.5, c: accent.c * 0.6, h: accent.h }, bg, 4.5),
    } satisfies Vars);
  }
  if (pickText) {
    const text = hexToLch(pickText);
    Object.assign(v, { "--pgx-side-muted": legible(text, bg, 4.5), "--pgx-side-fg": legible(text, bg, 7) } satisfies Vars);
  }
  if (pickOn) {
    const on = dark ? night(pickOn, 0.65, 0.36) : pickOn;
    Object.assign(v, { "--pgx-side-on": on, "--pgx-side-on-fg": inkOn(on), "--pgx-side-on-icon": inkOn(on), "--pgx-side-name": legible(hexToLch(on), bg, 4.5) } satisfies Vars);
  }
  // the count of new replies: the button colour, unless it would vanish into the menu
  const lost = contrast(a["--pgx-btn"], bg) < 1.6;
  return { ...v, "--pgx-side-badge": lost ? ink : a["--pgx-btn"], "--pgx-side-badge-fg": lost ? inkOn(ink) : a["--pgx-btn-fg"] };
}

function sidebarPreset(look: Look, dark: boolean, g: Vars, a: Vars): Vars {
  const hex = accentHex(look.accent), { c, h } = hexToLch(hex), base = BASES[look.base];
  if (look.sidebar === "accent") {
    const bg = lch(dark ? 0.22 : 0.3, c * (dark ? 0.38 : 0.58), h);
    return {
      "--pgx-side-bg": bg, "--pgx-side-line": lch(dark ? 0.3 : 0.37, c * 0.5, h), "--pgx-side-fg": "#ffffff", "--pgx-side-muted": readable(0.82, c * 0.16, h, [bg], 5.5, 1), "--pgx-side-hover": "rgb(255 255 255 / .1)",
      "--pgx-side-on": "rgb(255 255 255 / .17)", "--pgx-side-on-fg": "#ffffff", "--pgx-side-on-icon": lch(0.9, c * 0.25, h), "--pgx-side-branch": "rgb(255 255 255 / .22)", "--pgx-side-name": lch(0.84, c * 0.35, h),
    };
  }
  if (look.sidebar === "light" && !dark) {
    return {
      "--pgx-side-bg": look.style === "sorbet" ? "#ffffff" : g["--pgx-surface-2"], "--pgx-side-line": g["--pgx-card-border"], "--pgx-side-fg": g["--color-slate-900"], "--pgx-side-muted": g["--color-slate-600"], "--pgx-side-hover": alpha(g["--color-slate-900"], 0.055),
      "--pgx-side-on": a["--color-brand-100"], "--pgx-side-on-fg": a["--color-brand-800"], "--pgx-side-on-icon": a["--color-brand-700"], "--pgx-side-branch": alpha(g["--color-slate-900"], 0.2), "--pgx-side-name": a["--color-brand-600"],
    };
  }
  // the dark menu; the light one looks like this too while the app is in dark mode
  const own = look.base === "slate" && look.style === "classic", bg = own ? "#0b0b0f" : lch(look.sidebar === "light" ? 0.17 : 0.155, Math.min(base.hi * 0.6, 0.016), base.h);
  const blue = look.accent === "pitchgix", icon = blue ? "#6ea8ff" : readable(0.77, c * 0.58, h, [bg], 5.5, 1);
  return {
    "--pgx-side-bg": bg, "--pgx-side-line": own ? "#161a22" : lch(0.27, Math.min(base.hi * 0.6, 0.016), base.h), "--pgx-side-fg": "#ffffff", "--pgx-side-muted": own ? "#94a3b8" : lch(0.73, Math.min(base.hi, 0.03), base.h), "--pgx-side-hover": "rgb(255 255 255 / .07)",
    "--pgx-side-on": blue ? "rgb(59 140 255 / .18)" : alpha(lch(0.67, c * 0.85, h), 0.22), "--pgx-side-on-fg": "#ffffff", "--pgx-side-on-icon": icon, "--pgx-side-branch": "rgb(255 255 255 / .14)", "--pgx-side-name": blue ? "#93c5fd" : icon,
  };
}

function shadows(look: Look, dark: boolean, g: Vars, a: Vars): Vars {
  const btn = a["--pgx-btn"], sorbet = look.style === "sorbet";
  const lift = dark ? `0 0 0 1px ${alpha(a["--color-brand-500"], 0.25)}, 0 18px 40px -18px ${alpha(a["--color-brand-500"], 0.45)}` : `0 14px 30px -12px ${alpha(g["--color-slate-900"], 0.18)}, 0 2px 6px ${alpha(g["--color-slate-900"], 0.05)}`;
  if (sorbet) {
    const gloss = "inset 0 1px 0 rgb(255 255 255 / .32), inset 0 -2px 0 rgb(0 0 0 / .13)";
    return {
      "--pgx-card-shadow": dark ? "0 1px 2px rgb(0 0 0 / .4)" : `0 1px 0 ${alpha(g["--color-slate-900"], 0.05)}, 0 3px 6px -2px ${alpha(g["--color-slate-900"], 0.06)}, 0 14px 28px -20px ${alpha(g["--color-slate-900"], 0.3)}`,
      "--pgx-lift": lift, "--pgx-btn-shadow": `${gloss}, 0 2px 5px -2px ${alpha(btn, 0.5)}`, "--pgx-btn-shadow-hover": `${gloss}, 0 7px 16px -6px ${alpha(btn, 0.6)}`, "--pgx-btn-glow": alpha(btn, 0.7),
    };
  }
  return {
    "--pgx-card-shadow": dark ? "0 1px 2px rgb(0 0 0 / .4)" : look.base === "slate" ? "0 1px 2px rgb(49 46 129 / .05), 0 10px 28px -16px rgb(49 46 129 / .28)" : `0 1px 2px ${alpha(g["--color-slate-900"], 0.05)}, 0 10px 28px -16px ${alpha(g["--color-slate-900"], 0.28)}`,
    "--pgx-lift": lift, "--pgx-btn-shadow": `0 2px 6px -2px ${alpha(btn, 0.5)}`, "--pgx-btn-shadow-hover": `0 6px 16px -6px ${alpha(btn, 0.6)}`, "--pgx-btn-glow": alpha(btn, 0.7),
  };
}

/** The dark cover of a client report (white text on it), the same in light and dark mode. */
function cover(look: Look): Vars {
  if (look.accent === "pitchgix") return { "--pgx-cover-1": "#0a1730", "--pgx-cover-2": "#0c2a52", "--pgx-cover-3": "#0b3a5e", "--pgx-cover-light": "#0e7490", "--pgx-cover-accent": "#a5f3fc" };
  const { c, h } = hexToLch(accentHex(look.accent));
  return {
    "--pgx-cover-1": lch(0.2, c * 0.28, h), "--pgx-cover-2": lch(0.28, c * 0.45, h), "--pgx-cover-3": lch(0.33, c * 0.5, h), "--pgx-cover-light": lch(0.44, c * 0.65, h - 25), "--pgx-cover-accent": lch(0.9, c * 0.3, h),
  };
}

/** Every colour of a look, for light or dark mode. */
export function colourVars(look: Look, dark: boolean): Vars {
  const g = greys(look, dark), a = accents(look, dark, g);
  return { ...g, ...a, ...cover(look), ...sidebar(look, dark, g, a), ...shadows(look, dark, g, a) };
}

/** What does not change with light or dark mode: corners, font and spacing. */
export function shapeVars(look: Look): Vars {
  // Sorbet is rounder at the same setting: fuller buttons, softer cards
  const r = RADII[look.radius] * (look.style === "sorbet" ? 1.5 : 1), px = (k: number) => `${Math.round(r * k * 10) / 10}px`;
  return {
    "--radius-sm": px(0.4), "--radius-md": px(0.6), "--radius-lg": px(0.8), "--radius-xl": px(1.2), "--radius-2xl": px(1.6), "--radius-3xl": px(2.4),
    "--pgx-r-ctl": px(look.style === "sorbet" ? 1.2 : 1),
    // strips of tabs: fully round in Sorbet (half the height of one row), unless the corners are meant to be square
    "--pgx-r-seg": look.style === "sorbet" && RADII[look.radius] >= RADII.soft ? "1.25rem" : px(1.4),
    "--pgx-font": FONTS[look.font].css,
    "--spacing": `${SPACINGS[look.spacing].rem}rem`,
  };
}

const body = (v: Vars) => Object.entries(v).map(([k, x]) => `${k}:${x}`).join(";");

/**
 * The style sheet of the themes a page may show. The default one applies on its own; the others apply when
 * <html data-look="0..2"> names them. With one theme in `show`, that attribute does nothing.
 */
export function lookCss(themes: Look[], fallback: number, show: "all" | "default"): string {
  const rule = (sel: string, look: Look) =>
    `${sel}{${body(shapeVars(look))};${body(colourVars(look, false))};font-size:${TEXT_SIZES[look.text].pct}%}` +
    `${sel}.dark{${body(colourVars(look, true))}}`;
  let css = rule("html:root:root", themes[fallback]);
  if (show === "all") themes.forEach((t, i) => { if (i !== fallback) css += rule(`html:root:root[data-look="${i}"]`, t); });
  return css;
}
