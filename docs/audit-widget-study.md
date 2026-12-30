# Audit widget: study of Rank Networks' "GBP audit embed"

Studied on 22 Dec 2026 from app.ranknetworks.com/gbp-audit-embed (signed in, no package, so "New widget" was locked).
The rest comes from the app's own JavaScript (EmbedWidgets, GbpAuditForm, EmbedGbpAudit, auditWidget,
FreeGbpAudit), read with REA 7.1.0 `analyze-javascript-application` (endpoints) and by reading the formatted code.

## Endpoints (found by REA)

| Who | Call | What |
| --- | --- | --- |
| Agency | `GET/POST /api/embed/widgets`, `PUT/DELETE /api/embed/widgets/:id` | widgets |
| Agency | `GET /api/embed/leads?take=100` | the 100 latest requests |
| Agency | `POST /api/embed/leads/:id/run`, `/send`, `/reject` | approve or run the full audit, send the report, reject |
| Visitor | `GET /api/public/embed/:key` | the form's brand and whether it gives the free report |
| Visitor | `POST /api/public/embed/:key/keywords` | keyword ideas from the business name and category |
| Visitor | `GET /api/public/embed/:key/competitors?lat&lng&keyword&placeId` | nearby businesses for the first keyword |
| Visitor | `POST /api/public/embed/:key/audit` | the request |

## Agency side

**One settings panel** with a live preview beside it ("Create and get code" / "Save settings"):

1. **Widget name**: only the agency sees it.
2. **How many audits, and what they use**
   - Requests a day: 1 to 500, default 50. Past the cap, requests are still saved and the person is told the report is coming, but nothing runs until the agency approves.
   - Automatic audits a day: 0 to 100, default 10. Shown only for "Run automatically".
   - The same business audited twice in a week reuses the first report and costs nothing.
3. **What happens when a lead comes in**
   - What each request gets (default: Ask me first):
     - **Send the free report**: at once, no credits.
     - **Ask me first**: waits. Approve runs the full audit, or reject it.
     - **Run automatically**: the full audit runs on its own up to the daily number; the rest wait. With no audits left, people get the free report instead.
   - Email the report to the visitor automatically (on by default). Off: a finished report waits, and the agency presses Send the report.
   - Email me when a new lead comes in (on by default): name, email, business, phone and quick score.
   - The visitor always gets an email straight away saying the request is in.
4. **How it looks**: agency name (sender name on emails, name on reports), logo (upload or link), colour (default #7c3aed), hide "Powered by". This is account branding, shared with reports and emails.
5. **Your link and your own address**: a link to the form on its own page, the code to paste, and the agency's own domain for the reports.

**Embed code**: an iframe (`/embed/gbp-audit?k=<key>`, min-height 420) plus a script that sets the height from a `postMessage` and checks the sender's origin. The key is public and only lets a visitor send a request.

**Widget card**: name, on/off switch, leads count, "x of cap today", the mode, "You send each report" / "Reports go out on their own", lead emails on/off. Buttons: Settings, Get code, Preview, Delete (deletes the widget and its leads).

**Audit requests** (filter by widget). Columns: Person (name, email, phone), Business (address, keywords, competitors, notes, website), Quick score (score and grade), Status, Where from (the widget and the page it sat on), When.

| Status | Meaning |
| --- | --- |
| Waiting for you | Approve to run the full audit and email it, or reject. Nothing charged. |
| No audits left | Tried to run automatically with no audits left. |
| Rejected | Can still be approved later. |
| Audit running | Emailed when it finishes. |
| Audit ready / Ready to send | Finished. Goes out on its own, or waits for Send the report. |
| Report sent | Emailed. |
| Audit failed | Retry from the audit screen. |
| Spam | Throwaway email or the bot trap. Saved, cannot be run. |

Actions: open the report (free or full), Send the report, Run the full audit (after a free report), Approve (asks first: "uses 1 audit"), Reject. Burst or cap requests show why they were not run automatically.

## Visitor side

Six steps, with a step bar, in the agency's colour and logo:

1. **Your business**: Google search, the picked card shows the address and website.
2. **Search terms**: up to 3. Ideas load for the business and the first one is pre-picked; own terms can be typed.
3. **Service area**: Nearby / Local / Citywide / Wide (0.8, 1.6, 2.4, 4 km apart; miles in the US and UK) on a 49-point grid. For the free report this only says what the full audit would map.
4. **Competitors** (skippable): nearby businesses for the first term; pick up to 3, mark one as "the one to beat".
5. **Your goal** (skippable): one goal plus optional notes.
6. **Your details**: name, email, phone (optional), a summary of the request, a hidden bot trap. No consent box.

After sending: "Thanks, we have your request". The report is **emailed**, never shown on screen ("check your spam folder").

## The free report

Profile, rank for each term at the business address with who holds the top 3, the picked competitors' rank in the same search, website (title, headings, schema, name/address/phone match), mobile speed, citations, AI search, one score and a fix plan.

## The full audit

The paid GBP audit: a 49-point rank map per keyword, competitor benchmarks, and the rest of the full report. In PitchGix this is the **Deep GBP audit**.

## How PitchGix maps it

| Rank Networks | PitchGix |
| --- | --- |
| Free report | Business Profile audit with its map grid off, plus the rank of the picked competitors at the address. Citations are not measured in PitchGix, so they are not claimed. |
| Full audit (1 audit) | Deep GBP audit on a 7 × 7 grid; uses one audit credit and grid credits of the team |
| No audits left | Not enough audit or grid credits, so the free report goes out instead |
| Emails from Rank Networks under your name | Emails from a mailbox the agency picks for the form (PitchGix sends only through users' own mailboxes) |
| Account branding, own domain, logo upload | Agency name, logo link and colour on the form; own domain and logo upload are not built |
| Goals: general, more calls, more walk-ins, beat a competitor, reputation | The Deep audit's four goals, because they are what its fix plan acts on |
