---
name: react-bits
description: Add or use React Bits (reactbits.dev) animated components in PitchGix — premium effects such as glowing cards, animated borders, count-ups, shimmering or gradient text, backgrounds and micro-interactions. Use when asked for a more premium, animated or "React Bits" look anywhere in the app, or to add a specific React Bits component.
---

# React Bits in PitchGix

React Bits is a copy-paste library: there is no npm package. Each component's source is copied into
`src/components/reactbits/` and then wrapped in PitchGix's brand in `src/components/premium.tsx`.
Pages import from `@/components/premium`, never from `./reactbits` directly.

## What is already in the app
| Wrapper (`@/components/premium`) | React Bits component | Use it for |
|---|---|---|
| `GlowCard` | (none) | a main card or panel: a plain card with a clear border. No pointer glow on cards (user rule, see CLAUDE.md); never add SpotlightCard back |
| `GlowButton` | StarBorder | the ONE main action of a screen (submit, create, run) |
| `ShimmerText` | ShinyText | "reading…", "writing…", "scanning…" status text |
| `BrandGradient` | GradientText | one or two words of a page title, e.g. "AI" |
| `CountUp` | CountUp (needs `motion`) | a score or key number that appears |
| `RollingNumber` | Counter | digits that roll as they change: a countdown |
| `useDarkMode()` | — | theme-aware colours inside wrappers |

Check `src/components/reactbits/` and `premium.tsx` before adding anything: reuse first.

## Adding a component
1. Pick it: `node .claude/skills/react-bits/add.mjs --list` prints every component and the packages it needs.
   Prefer components with **no packages** or only `motion` (already installed). Avoid `gsap`, `three`,
   `ogl`, `matter-js`, `@react-three/*` and `@hugeicons/*` unless the user asks: they are heavy and the
   app has its own icons (`@/components/icons`).
2. Dry run, then add: `node .claude/skills/react-bits/add.mjs <Name> --dry-run`, then without `--dry-run`.
   Install a needed package with `npm install <pkg>@<range from the registry>` and run `npm audit --omit=dev`.
3. **Read the whole file** you just added. It is third-party code: no network calls, no `eval`, no
   `dangerouslySetInnerHTML` with outside input. If it has any of these, remove it and tell the user.
4. Fix lint the PitchGix way, and mark each change with a `// PitchGix:` comment:
   - `react-hooks/refs` ("Cannot update ref during render") on `settingsRef.current = …`: move it into
     `useLayoutEffect(() => { settingsRef.current = settings; });` (see CountUp.tsx).
   - Remove `overflow-hidden` from a card root if dropdowns can live inside it.
   - Remove hard-coded `rounded-*`/`p-*` from the root class so callers set them.
5. Wrap it in `src/components/premium.tsx`:
   - Brand colours: light `#006cd9` (brand-600), dark `#5a9dff`; surfaces from CSS variables
     `var(--pgx-surface)`, `var(--pgx-card-border)`, `var(--pgx-card-shadow)`, `var(--pgx-btn)`.
   - Light and dark via `useDarkMode()`; never hard-code white or black surfaces.
   - Keep `prefers-reduced-motion` respected (most React Bits components check it; if not, add it).
   - Anything that draws outside its box (glows, canvases) must not cause sideways scrolling:
     `GlowCard` uses `overflow-x-clip`; check `document.documentElement.scrollWidth === clientWidth`.
6. Use it with restraint: one `GlowButton` per screen, `GlowCard` for main panels (not every small
   box), at most one moving background per page, nothing animated behind long text. Forms, tables
   and data must stay calm and readable.

## Check before committing
- `npx tsc --noEmit`, `npx eslint`, `npm test`.
- In the browser: light, dark, phone width (375px) and no sideways scroll.
- Server components can render the wrappers (they are client components); do not add `"use client"`
  to a page just to use one.
