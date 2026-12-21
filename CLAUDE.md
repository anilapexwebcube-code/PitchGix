# PitchGix: project rules

## Reports and downloads
- A report is saved as a real PDF file downloaded straight from the server (headless Chrome renders a short-lived signed print copy of the report, as `/api/gmb/pdf` and `/api/gmb/grid-pdf` do). Never use the browser's print dialog (`window.print()`) for "Save as PDF".
- Every report that offers a PDF also offers a Word file (`.docx`, built with the `docx` package, as `src/lib/gmb/docx.ts` does).

## UI
- No blue glow that follows the pointer on cards (`GlowCard` is a plain card).
- Card and option borders must be clearly visible in light and dark mode: use `border-line` / `--pgx-card-border`, never a near-white border.
- No empty stretches inside a card: lay rows out so the space is used, or put items side by side.
