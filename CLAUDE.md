# PitchGix: project rules

## Reports and downloads
- A report is saved as a real PDF file downloaded straight from the server (headless Chrome renders a short-lived signed print copy of the report, as `/api/gmb/pdf` and `/api/gmb/grid-pdf` do). Never use the browser's print dialog (`window.print()`) for "Save as PDF".
- Every report that offers a PDF also offers a Word file (`.docx`, built with the `docx` package, as `src/lib/gmb/docx.ts` does).

## UI
- No blue glow that follows the pointer on cards (`GlowCard` is a plain card).
- Card and option borders must be clearly visible in light and dark mode: use `border-line` / `--pgx-card-border`, never a near-white border.
- No empty stretches inside a card: lay rows out so the space is used, or put items side by side.

## When something new is added or changed
Every new tool or feature, and every change to one (also a rename or a removal), is carried through the whole platform, **after the user confirms**:

1. When the work itself is done, go through the list below and look in the code for other places that mention or depend on it.
2. Tell the user, in plain words, each place that needs an update and what would change there. Name only places that really need it. If there are none, say so.
3. Wait for a yes, then update exactly the places the user agreed to. Do not change them before that, and do not leave them out silently.

Places to check:
- **Access control**: the tool list `src/lib/tools.ts`, the ticks per team (`/team`), `requireTool` on its pages, actions and API routes, daily limits (`src/lib/gmb/tool-allowance.ts`), extension access (`src/lib/api-tokens.ts`). Say which teams would get a new tool; admins have it at once.
- **Finding it**: side menu (`src/lib/menu.ts`), GMB tools page, search in the top bar, links from related tools and business pages.
- **Dashboard and bell**: counts and cards (`src/lib/dashboard.ts`, `src/app/(app)/page.tsx`), notifications.
- **Records**: activity log (`src/lib/activity.ts`), everything one user has (`src/lib/users/data.ts`).
- **Settings and background work**: settings, email and Slack messages, cron route, `worker/`, new variables in `.env.example`.
- **Reports**: PDF and Word, CSV, client links.
- **Public pages**: home page, features menu, free tools, privacy and terms when new data is collected or shared.
- **Database and notes**: pending migrations (never run on the live database without a yes), `docs/`, help texts, this file.
