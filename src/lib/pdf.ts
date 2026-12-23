import "server-only";
// Turns one of our own pages into a PDF with headless Chrome: on Vercel the Chromium build from
// @sparticuz/chromium, on a developer machine the installed Chrome (or PDF_CHROME_PATH).
import fs from "node:fs";
import chromium from "@sparticuz/chromium";
import puppeteer, { type Browser } from "puppeteer-core";

const LOCAL_CHROME = [
  process.env.PDF_CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

async function launch(): Promise<Browser> {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    chromium.setGraphicsMode = false; // no WebGL needed: the report is plain HTML and SVG
    return puppeteer.launch({
      args: await puppeteer.defaultArgs({ args: chromium.args, headless: "shell" }),
      executablePath: await chromium.executablePath(),
      headless: "shell",
    });
  }
  const exe = LOCAL_CHROME.find((p) => p && fs.existsSync(p));
  if (!exe) throw new Error("No Chrome found on this computer for making PDFs. Set PDF_CHROME_PATH to chrome.exe.");
  return puppeteer.launch({ executablePath: exe, headless: true });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Opens `target` in headless Chrome, waits for fonts and pictures, and hands the page to `work`.
 * `target` is one of our page addresses, or { html } for a finished document with JavaScript off.
 */
async function withPage<T>(target: string | { html: string }, work: (page: import("puppeteer-core").Page) => Promise<T>): Promise<T> {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 900, height: 1270, deviceScaleFactor: 1 });
    // reduced motion: count-ups and other effects show their final state instead of a frame mid-animation
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }]);
    if (typeof target !== "string") {
      // our own HTML with system fonts and no pictures: nothing to wait for once it is in
      await page.setJavaScriptEnabled(false);
      await page.setContent(target.html, { waitUntil: "load", timeout: 40_000 });
      return await work(page);
    }
    const res = await page.goto(target, { waitUntil: "networkidle0", timeout: 40_000 });
    if (!res || !res.ok()) throw new Error(`The report page answered HTTP ${res?.status() ?? "–"}.`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      // map tiles and other pictures: wait until each has loaded or failed
      await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
    });
    return await work(page);
  } finally {
    await browser.close().catch(() => {});
  }
}

/** A4 PDF of the page at `url`, with the title and page numbers in the footer. */
export async function pdfFromUrl(url: string, footerTitle: string): Promise<Uint8Array> {
  return withPage(url, (page) => page.pdf(a4(footerTitle)));
}

/** A4 PDF of a finished HTML document (made on the server, every value escaped), like pdfFromUrl. */
export async function pdfFromHtml(html: string, footerTitle: string): Promise<Uint8Array> {
  return withPage({ html }, (page) => page.pdf(a4(footerTitle)));
}

function a4(footerTitle: string): import("puppeteer-core").PDFOptions {
  return {
    format: "A4",
    printBackground: true,
    scale: 0.9,
    margin: { top: "12mm", bottom: "14mm", left: "11mm", right: "11mm" },
    displayHeaderFooter: true,
    headerTemplate: "<div></div>",
    footerTemplate: `<div style="width:100%;padding:0 11mm;font-family:Arial,Helvetica,sans-serif;font-size:7.5px;color:#64748b;display:flex;justify-content:space-between"><span>${esc(footerTitle)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
  };
}

/** PNG pictures of the elements matching each selector on the page at `url` (null when one is missing). */
export async function elementPngs(url: string, selectors: string[]): Promise<(Uint8Array | null)[]> {
  return withPage(url, async (page) => {
    await page.setViewport({ width: 900, height: 1270, deviceScaleFactor: 2 });
    const out: (Uint8Array | null)[] = [];
    for (const sel of selectors) {
      const el = await page.$(sel);
      out.push(el ? await el.screenshot({ type: "png" }) : null);
    }
    return out;
  });
}

/** PNG picture of a finished HTML document (every value escaped). Web fonts named in it are waited for. */
export async function pngFromHtml(html: string, width: number, height: number): Promise<Uint8Array> {
  return withPage({ html }, async (page) => {
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.evaluate(() => Promise.race([document.fonts.ready.then(() => null), new Promise((r) => setTimeout(r, 8_000))]));
    return page.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } });
  });
}
