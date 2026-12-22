# Site audit: what was studied and what PitchGix builds

## How the study was done

- **Rank Networks' tool code.** The public JavaScript for their Site Audit page and their shared client report was run through REA (`rea-agents@7.1.0`, `analyze-javascript-application`), then made readable and read in full. That gave the API (projects, crawls and progress, report, settings, share link, ignoring a finding, competitors, rank movement, Search Console and Analytics), the list of 65 checks with their severity rules, the scoring and every report section.
- **Their set-up wizard, in the user's account.** Walked through without starting a crawl (it asks for a paid package at the last step).
- Nothing below is guessed. Where a rule could not be read from their code, PitchGix either uses its own written rule (noted below) or does not have the check.

## Their flow

1. **Your site:** the address; redirects are followed and reported.
2. **The business:** name, city and state (used for their AI-answer checks).
3. **Connect data:** Google Search Console (recommended), Google Analytics (pending Google approval).
4. **Crawl depth:** 100, 500 (default) or 1,500 pages. Stops early on a small site.
5. **Review and start.**

The workspace lists every site with its health score, status and filters (need review, running, healthy, needs improvement, poor). The report has an overview, an action plan (P1 fix first, P2 plan next, P3 tidy up), the issues with evidence and an ignore option, the pages table, and tabs for performance, security, rankings, backlinks and AI presence. Exports are CSV only; their PDF is the browser's print dialog.

## What PitchGix builds

- The same four set-up steps (Search Console is left out, see below), saved as you go.
- A real crawler (`src/lib/site-audit/crawl.ts`): follows robots.txt the way Googlebot would, reads the sitemaps, fetches each page once without following redirects automatically, a few pages at a time, and refuses private network addresses.
- 58 checks (`catalogue.ts`, `checks.ts`), each with plain wording, the fix steps, a suggested owner and the source it rests on.
- Severity and priority follow their rules: blocking confirmed problems are critical and P1; other confirmed problems are high; appearance is medium; hygiene is low; disputed checks are shown but not scored.
- **Health** = share of the pages read with no confirmed problem on them. Each area grade = 100 − Σ weight × (0.4 + 0.6 × √share of pages), with weights 45 / 25 / 10 / 4 by severity. Security: HTTPS 50, certificate within 14 days 25, each of six headers 5, mixed content 15.
- Report tabs: Overview, Action plan, Issues (with ignore and reason), Pages, Links, Content, Speed/security/AI, Settings. "Since your last crawl" compares only pages read both times.
- A client link (read-only, not indexed, can be turned off), a **server PDF** and a **Word file** (project rule), and CSV exports of pages, issues and the plan.
- The crawl moves while the report page is open and continues from the cron tick when it is closed. Mobile speed (PageSpeed, about a minute) runs only with the page open; after 30 minutes without it the report goes on without speed.

## Not built, and why

| Their feature | Why not |
| --- | --- |
| Search Console data (rankings, clicks, impressions, the 3 GSC checks) | Needs Google OAuth for each client and Google's approval. Shown as "Needs Search Console: not collected yet". |
| Google Analytics | Their own tool is still waiting for Google's approval. |
| Backlinks | Needs a paid link index. |
| Competitors and rank movement | Needs paid ranking data. |
| AI presence (whether ChatGPT and others name the business) | Needs paid AI answer tracking. We check only whether AI crawlers can read the site. |
| Boilerplate titles, templated location pages, title vs H1 mismatch | Their exact rules are not in the code we could read. |

Our own rules (theirs were not readable): the home page counts as blocked when robots.txt forbids it or it answers 401, 403, 429 or 503; the site counts as JavaScript-only navigation when the home page loads but has fewer than two plain internal links and the crawl could reach at most two pages.
