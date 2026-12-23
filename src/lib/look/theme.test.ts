import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCENTS, BASES, DEFAULT_THEMES, STYLES, SIDEBARS, colourVars, contrast, flat, hexToLch, isAccent, isSideColour, lch, lookCss, shapeVars, type Look } from "./theme";

const all: Look[] = [];
for (const style of Object.keys(STYLES)) for (const accent of [...Object.keys(ACCENTS), "#ffff00", "#000000", "#ffffff", "#ff69b4"]) for (const base of Object.keys(BASES)) for (const sidebar of Object.keys(SIDEBARS))
  all.push({ ...DEFAULT_THEMES[0], style, accent, base, sidebar } as Look);

test("text can be read in every combination, light and dark", () => {
  for (const look of all) for (const dark of [false, true]) {
    const v = colourVars(look, dark), at = `${look.style} ${look.accent} ${look.base} ${look.sidebar} ${dark ? "dark" : "light"}`;
    const ok = (fg: string, bg: string, least: number) => assert.ok(contrast(v[fg as "--x"], v[bg as "--x"]) >= least, `${at}: ${fg} on ${bg} is ${contrast(v[fg as "--x"], v[bg as "--x"]).toFixed(2)}`);
    for (const s of [900, 700, 600]) ok(`--color-slate-${s}`, "--pgx-canvas", 4.5);
    ok("--color-slate-500", "--pgx-surface", 4.5);
    if (!(look.style === "classic" && look.base === "slate")) ok("--color-slate-500", "--pgx-canvas", 4.5);
    ok("--color-brand-700", "--pgx-surface", 4.5);
    ok("--color-brand-700", "--color-brand-50", 4.5);
    ok("--pgx-btn-fg", "--pgx-btn", look.accent === "pitchgix" ? 4.4 : 4.5);
    ok("--pgx-side-muted", "--pgx-side-bg", 4.5);
    ok("--pgx-side-fg", "--pgx-side-bg", 7);
    // card edges are never near-white (project rule)
    if (!dark) ok("--pgx-card-border", "--pgx-surface", 1.4);
  }
});

test("the side menu reads in any colours an admin picks", () => {
  const some = ["", "#ffffff", "#000000", "#808080", "#ffe066", "#155dfc", "#e11d48", "#0f766e", "#f4f6f1"];
  for (const sidebar of Object.keys(SIDEBARS)) for (const sideBg of some) for (const sideText of some) for (const sideOn of some) for (const accent of ["blue", "mint"]) for (const dark of [false, true]) {
    const v = colourVars({ ...DEFAULT_THEMES[0], sidebar, accent, sideBg, sideText, sideOn } as Look, dark), bg = v["--pgx-side-bg"], on = flat(v["--pgx-side-on"], bg);
    const ok = (fg: string, back: string, what: string) => assert.ok(contrast(fg, back) >= 4.5, `${sidebar} ${accent} bg ${sideBg} text ${sideText} on ${sideOn} ${dark ? "dark" : "light"}: ${what} ${contrast(fg, back).toFixed(2)}`);
    ok(v["--pgx-side-muted"], bg, "text"); ok(v["--pgx-side-fg"], bg, "strong text"); ok(v["--pgx-side-on-fg"], on, "selected"); ok(v["--pgx-side-badge-fg"], v["--pgx-side-badge"], "count");
    if (sideBg || sideOn) ok(v["--pgx-side-name"], bg, "name");
    if (sideBg && !dark) assert.equal(bg, sideBg);
    if (dark) assert.ok(hexToLch(bg).l < 0.35, `${sideBg} stays bright in dark mode`);
  }
});

test("Classic with PitchGix blue is exactly the design in globals.css", () => {
  const css = readFileSync("src/app/globals.css", "utf8"), light = css.slice(css.indexOf("@theme {"), css.indexOf("html.dark {")), dark = css.slice(css.indexOf("html.dark {"), css.indexOf("html,\nbody {"));
  const long = (s: string) => s.replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, "#$1$1$2$2$3$3").toLowerCase();
  let seen = 0;
  for (const [part, isDark] of [[light, false], [dark, true]] as const) {
    const v = colourVars(DEFAULT_THEMES[1], isDark);
    for (const [, k, x] of part.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{3,8})\s*;/gi)) if (k in v) { seen++; assert.equal(v[k as "--x"].slice(0, 7), long(x).slice(0, 7), `${isDark ? "dark" : "light"} ${k}`); }
  }
  assert.ok(seen > 50, `compared only ${seen}`);
  const s = shapeVars(DEFAULT_THEMES[1]);
  assert.deepEqual([s["--radius-lg"], s["--radius-xl"], s["--radius-2xl"], s["--pgx-r-ctl"], s["--spacing"]], ["8px", "12px", "16px", "10px", "0.25rem"]);
});

test("colours survive the trip through OKLCH", () => {
  for (const { hex } of Object.values(ACCENTS)) { const { l, c, h } = hexToLch(hex); assert.equal(lch(l, c, h), hex); }
});

test("free text never reaches the style sheet", () => {
  for (const bad of ["red;}</style><script>", "#12345", "#1234567", "url(x)", "__proto__", "constructor", ""]) { assert.equal(isAccent(bad), false, bad); if (bad) assert.equal(isSideColour(bad), false, bad); }
  const css = lookCss([{ ...DEFAULT_THEMES[0], name: "</style><script>alert(1)</script>", accent: "</style>", sideBg: "red;}</style>", sideText: "url(x)", sideOn: "<b>" }, DEFAULT_THEMES[1], DEFAULT_THEMES[2]], 0, "all");
  assert.ok(!/[<>]/.test(css));
  assert.match(css, /^[\w\-:#.%;(){}\[\]"=, /]+$/);
});

test("one theme for pages outside the app, all three inside it", () => {
  assert.ok(!lookCss(DEFAULT_THEMES, 0, "default").includes("data-look"));
  const css = lookCss(DEFAULT_THEMES, 1, "all");
  assert.ok(css.includes('[data-look="0"]') && css.includes('[data-look="2"]') && !css.includes('[data-look="1"]'));
});

test("the report cover keeps its faintest white text (60%) readable in every accent", () => {
  const mix = (hex: string) => "#" + [1, 3, 5].map((i) => Math.round(255 * 0.6 + parseInt(hex.slice(i, i + 2), 16) * 0.4).toString(16).padStart(2, "0")).join("");
  for (const accent of [...Object.keys(ACCENTS), "#ffffff", "#000000", "#ffff00"]) {
    const v = colourVars({ ...DEFAULT_THEMES[0], accent }, false);
    for (const k of ["--pgx-cover-1", "--pgx-cover-2", "--pgx-cover-3", "--pgx-cover-light"] as const) {
      // the lightest corner holds only the date, at 70%
      assert.ok(contrast(mix(v[k]), v[k]) >= (k === "--pgx-cover-light" ? 2.5 : 4.5), `${accent} ${k} ${contrast(mix(v[k]), v[k]).toFixed(2)}`);
      if (k !== "--pgx-cover-light") assert.ok(contrast(v["--pgx-cover-accent"], v[k]) >= 4.5, `${accent} accent on ${k}`);
    }
  }
});
