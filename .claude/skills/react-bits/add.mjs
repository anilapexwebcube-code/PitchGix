#!/usr/bin/env node
// Downloads one React Bits component (TypeScript + Tailwind) into src/components/reactbits/.
//   node .claude/skills/react-bits/add.mjs CountUp           -> writes src/components/reactbits/CountUp.tsx
//   node .claude/skills/react-bits/add.mjs CountUp --dry-run -> only prints what it would do
//   node .claude/skills/react-bits/add.mjs --list            -> every component, with the packages it needs
// It never installs packages: it prints them, so you can decide (see SKILL.md).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const REGISTRY = "https://reactbits.dev/r";
const OUT_DIR = path.join(process.cwd(), "src", "components", "reactbits");
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const name = args.find((a) => !a.startsWith("--"));

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" }, redirect: "error" });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

if (flags.has("--list")) {
  const registry = await getJson(`${REGISTRY}/registry.json`);
  const items = Array.isArray(registry) ? registry : registry.items ?? [];
  for (const item of items.filter((i) => i.name.endsWith("-TS-TW"))) {
    const deps = (item.dependencies ?? []).join(", ");
    console.log(`${item.name.slice(0, -6).padEnd(22)} ${deps ? `[${deps}] ` : ""}${item.description ?? ""}`);
  }
  process.exit(0);
}

if (!name || !/^[A-Za-z][A-Za-z0-9]{1,60}$/.test(name)) {
  console.error("Usage: node .claude/skills/react-bits/add.mjs <ComponentName> [--dry-run] [--force] | --list");
  process.exit(1);
}

const entry = await getJson(`${REGISTRY}/${name}-TS-TW.json`);
const files = entry.files ?? [];
if (files.length !== 1 || typeof files[0].content !== "string" || !files[0].path.endsWith(".tsx")) {
  console.error(`${name}: expected one .tsx file, got ${files.map((f) => f.path).join(", ") || "none"}. Add it by hand.`);
  process.exit(1);
}
const deps = entry.dependencies ?? [];
const target = path.join(OUT_DIR, `${name}.tsx`);
console.log(`${entry.title ?? name}: ${entry.description ?? ""}`);
console.log(`Packages it needs: ${deps.length ? deps.join(", ") : "none"}`);
if (entry.registryDependencies?.length) console.log(`Other registry items it needs: ${entry.registryDependencies.join(", ")}`);
console.log(`File: ${path.relative(process.cwd(), target)}`);

if (flags.has("--dry-run")) process.exit(0);
if (existsSync(target) && !flags.has("--force")) {
  console.error("That file already exists. Pass --force to replace it (local PitchGix changes in it would be lost).");
  process.exit(1);
}

let code = files[0].content;
const header = `// From React Bits (https://reactbits.dev, ${name}, TS + Tailwind), MIT + Commons Clause.\n// Copied as-is except where a comment marked PitchGix says otherwise.\n`;
const firstLine = code.split("\n", 1)[0].trim();
code = /^['"]use client['"];?$/.test(firstLine)
  ? `${firstLine}\n\n${header}${code.slice(code.indexOf("\n") + 1)}`
  : `${header}${code}`;
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(target, code.replace(/\r\n/g, "\n"));
console.log("Written. Now read it, fix lint, and wrap it in src/components/premium.tsx (see SKILL.md).");
