// The guides must describe the app as it is: every **label** in them, every page they open and every picture
// they show has to exist. HELP_AREA=outreach checks one file while it is being written.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import type { Guide } from "./types";

const HERE = path.join("src", "lib", "help");
const area = process.env.HELP_AREA;
const files = fs.readdirSync(HERE).filter((f) => /^guides-[\w-]+\.ts$/.test(f) && (!area || f === `guides-${area}.ts`));
const guides: Guide[] = [];
for (const f of files) guides.push(...(await import(pathToFileURL(path.resolve(HERE, f)).href)).default);

const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === "help" ? [] : walk(p);
  return /\.(tsx?|js|html)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
});
const norm = (s: string) => s.replace(/&apos;|&rsquo;|’/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\{" "\}/g, " ").replace(/\s+/g, " ");
const textsOf = (g: Guide) => [g.title, g.summary, ...g.need, ...g.steps.flatMap((s) => [s.title, s.text, s.shot?.caption ?? "", s.shot?.alt ?? ""]), ...g.tips, ...g.faq.flatMap((x) => [x.q, x.a])];
const none = (problems: string[]) => assert.deepEqual(problems, []);

test("every label named in a guide is in the app", () => {
  const source = [...walk("src"), ...walk("extension")].map((f) => norm(fs.readFileSync(f, "utf8"))).join("\n");
  none(guides.flatMap((g) => textsOf(g).flatMap((x) => [...x.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]).filter((l) => !source.includes(norm(l))).map((l) => `${g.slug}: ${l}`))));
});

test("every page a guide opens exists", () => {
  const pages = walk(path.join("src", "app")).filter((f) => f.endsWith("page.tsx"))
    .map((f) => "/" + path.dirname(path.relative(path.join("src", "app"), f)).split(path.sep).filter((x) => x !== "." && !x.startsWith("(")).join("/"));
  none(guides.filter((g) => !pages.includes(g.open.href)).map((g) => `${g.slug}: ${g.open.href}`));
});

test("guides are complete, and addresses are used once", () => {
  const slugs = guides.map((g) => g.slug);
  none(slugs.filter((s, i) => slugs.indexOf(s) !== i || !/^[a-z0-9-]+$/.test(s)));
  none(guides.filter((g) => g.steps.length < 3 || !g.need.length || !g.tips.length || !g.faq.length || !g.keywords.length).map((g) => g.slug));
  // arrows are drawn icons in this app, and the text uses plain punctuation
  none(guides.flatMap((g) => textsOf(g).filter((x) => /[→←—]/.test(x)).map((x) => `${g.slug}: ${x}`)));
  if (!area) none(guides.flatMap((g) => g.related.filter((r) => r === g.slug || !slugs.includes(r)).map((r) => `${g.slug}: ${r}`)));
});

test("every picture is on disk, with its size", () => {
  const sizes: Record<string, unknown> = JSON.parse(fs.readFileSync(path.join(HERE, "shots.json"), "utf8"));
  const names = guides.flatMap((g) => g.steps.flatMap((s) => (s.shot ? [s.shot.name] : [])));
  none(names.filter((n, i) => names.indexOf(n) !== i));
  none(names.filter((n) => !sizes[n] || !fs.existsSync(path.join("public", "help", `${n}.webp`))));
});
