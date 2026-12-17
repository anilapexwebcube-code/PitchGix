import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_QR_DESIGN, isHexColor, MAX_LOGO_SCALE, qrContrast, qrFileName, qrLayout, qrPdf, qrSvg } from "./qr-design";

const link = "https://search.google.com/local/writereview?placeid=ChIJj61dQgK6j4AR4GeTYWZsKWw";
const pixel = "data:image/png;base64,iVBORw0KGgo=";

test("keeps logos centred, in proportion, and small enough for error correction", () => {
  const modules = qrLayout(link, DEFAULT_QR_DESIGN, null).size - 8;
  for (const logo of [{ width: 100, height: 100 }, { width: 400, height: 100 }, { width: 50, height: 300 }]) {
    const layout = qrLayout(link, { ...DEFAULT_QR_DESIGN, logoScale: 5 }, logo);
    assert.ok(layout.logo && layout.logoArea);
    assert.ok(Math.abs(layout.logo.width / layout.logo.height - logo.width / logo.height) < 1e-9);
    assert.ok(Math.max(layout.logo.width, layout.logo.height) <= modules * MAX_LOGO_SCALE + 1e-9);
    assert.ok(layout.logoArea.width * layout.logoArea.height < modules * modules * 0.1);
    assert.equal(layout.logoArea.x * 2 + layout.logoArea.width, layout.size);
  }
  assert.equal(qrLayout(link, DEFAULT_QR_DESIGN, { width: 0, height: 10 }).logo, null);
});

test("rates colours by how well phones can scan them", () => {
  assert.equal(qrContrast(DEFAULT_QR_DESIGN), "good");
  assert.equal(qrContrast({ foreground: "#e07b00", background: "#ffffff" }), "weak");
  assert.equal(qrContrast({ foreground: "#ffffff", background: "#000000" }), "inverted");
  assert.equal(qrContrast({ foreground: "#ffff00", background: "#ffffff" }), "unreadable");
  assert.equal(qrContrast({ foreground: "#123456", background: "#123456" }), "unreadable");
  assert.equal(isHexColor("#12345"), false);
  assert.equal(isHexColor("#12\"><s"), false);
});

test("writes an SVG with the chosen colours and logo", () => {
  const svg = qrSvg(link, { foreground: "#0057b0", background: "#fffbe6", logoScale: 0.2 }, { dataUrl: pixel, width: 10, height: 10 });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /fill="#0057b0"/);
  assert.match(svg, /fill="#fffbe6"/);
  assert.ok(svg.includes(`<image href="${pixel}"`));
  assert.ok(!qrSvg(link, DEFAULT_QR_DESIGN, null).includes("<image"));
});

test("writes a PDF whose cross-reference table points at each object", () => {
  for (const logo of [null, { jpeg: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), width: 10, height: 10 }]) {
    const pdf = Buffer.from(qrPdf(link, DEFAULT_QR_DESIGN, logo)).toString("latin1");
    assert.ok(pdf.startsWith("%PDF-1.4\n") && pdf.endsWith("%%EOF\n"));
    const xref = Number(pdf.match(/startxref\n(\d+)/)?.[1]);
    assert.ok(pdf.startsWith("xref\n", xref));
    const offsets = [...pdf.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map((match) => Number(match[1]));
    assert.equal(offsets.length, logo ? 5 : 4);
    offsets.forEach((offset, index) => assert.ok(pdf.startsWith(`${index + 1} 0 obj`, offset)));
  }
});

test("names downloads after the business", () => {
  assert.equal(qrFileName("Joe’s Café, Leeds", "svg"), "joes-cafe-leeds-google-review-qr-code.svg");
  assert.equal(qrFileName("東京ラーメン", "pdf"), "google-review-qr-code.pdf");
  assert.equal(qrFileName("", "png"), "google-review-qr-code.png");
});
