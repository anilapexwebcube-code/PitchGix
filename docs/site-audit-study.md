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

- The same five set-up steps as theirs (site, business, connect your data, crawl depth, review), saved as you go. Connecting Google can be skipped and done later in the audit's Settings.
- A real crawler (`src/lib/site-audit/crawl.ts`): follows robots.txt the way Googlebot would, reads the sitemaps, fetches each page once without following redirects automatically, a few pages at a time, and refuses private network addresses.
- 65 checks (`catalogue.ts`, `checks.ts`), four of them only when Search Console is linked, each with plain wording, the fix steps, a suggested owner and the source it rests on.
- Severity and priority follow their rules: blocking confirmed problems are critical and P1; other confirmed problems are high; appearance is medium; hygiene is low; disputed checks are shown but not scored.
- **Health** = share of the pages read with no confirmed problem on them. Each area grade = 100 − Σ weight × (0.4 + 0.6 × √share of pages), with weights 45 / 25 / 10 / 4 by severity. Security: HTTPS 50, certificate within 14 days 25, each of six headers 5, mixed content 15.
- Report tabs: Overview, Action plan, Issues (with ignore and reason), Pages, Links, Content, Speed/security/AI, Search & AI, Settings. "Since your last crawl" compares only pages read both times.
- A client link (read-only, not indexed, can be turned off), a **server PDF** and a **Word file** (project rule), and CSV exports of pages, issues and the plan.
- The crawl moves while the report page is open and continues from the cron tick when it is closed. Mobile speed (PageSpeed, about a minute) runs only with the page open; after 30 minutes without it the report goes on without speed.

## Search, visits and AI (added after the first version)

| Part | Source | Cost | How it works |
| --- | --- | --- | --- |
| Search Console: clicks, times shown, click rate, position, top searches, rank movement, URL Inspection of key pages | Google Search Console API (`webmasters.readonly`) | Free | Linked per audit in Settings (`src/lib/site-audit/google.ts`). Read on every crawl. Rank movement = average position in the last 28 days against the 28 before. |
| The four Search Console checks | Same data | Free | Run only when Search Console returned data; otherwise they stay "not collected". |
| Google Analytics: visits, visitors, engaged visits, key events, channels, landing pages | GA4 Data API + Admin API (`analytics.readonly`) | Free | Same Google sign-in, GA4 property picked in Settings. |
| Does ChatGPT name the business | OpenAI key from Settings | A few OpenAI calls per check | On request ("Check now"), 10 an hour per user. Five customer questions, each answered on its own; the business counts as named when its website or full name is in the answer's list. Model knowledge only, no live search. |
| Backlinks, search competitors, rankings | DataForSEO (pay as you go) | Paid | Ready, switched off until `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD` are set. See `docs/site-audit-paid-data.md`. |

Google set-up for the free parts: in the Google Cloud project whose OAuth client is in Settings, switch on Google Search Console API, Google Analytics Data API and Google Analytics Admin API, and add the two read-only scopes to the OAuth consent screen. The sign-in uses the existing redirect address `/api/oauth/google/callback`. While the app is in Testing mode, only the test users added there (up to 100) can connect.

## Our own rules

- **Home page blocked**: robots.txt forbids it, or it answers 401, 403, 429 or 503.
- **JavaScript-only navigation**: the home page loads but has fewer than two plain internal links, and the crawl could reach at most two pages.
- **One title on many pages** (`TITLE_BOILERPLATE`): the same exact title on 5 or more pages. 2 to 4 pages stay "duplicate title".
- **Location pages from one template** (`TEMPLATED_LOCATION_PAGES`): two pages at least 75% the same text whose addresses share a word and differ only in one or two words, where each page's own title carries its differing word (the place). These are left out of "near-duplicate pages".
- **Title and H1 share no words** (`TITLE_H1_MISMATCH`, shown, not scored): the page has one H1, and the title (without the brand after the last `|`, `-` or `:`) shares no word of 3+ letters with it, common words left out.
- **Low click rate** (`GSC_LOW_CTR`): a page shown 100+ times whose click rate is under half of a rough usual rate for its position (28%, 15%, 10%, 7%, 5%, 4%, 3%, 2.5%, 2%, 1.8% for positions 1 to 10).
- **Two pages compete for one search** (`GSC_QUERY_CANNIBALISATION`): a search with 50+ views in 28 days where two or more pages each get at least a fifth of the views.
- **Not shown in 90 days** (`GSC_NO_IMPRESSIONS`): an indexable page read in the crawl that Search Console never showed in 90 days, on a site that Google does show.
- **Google ignores the canonical** (`GSC_CANONICAL_OVERRIDDEN`): URL Inspection's Google-chosen canonical differs from the page's own, for the home page and pages one click from it (up to 10 a crawl).

## Still not built

| Their feature | Why |
| --- | --- |
| Anything that needs data we do not have yet | Nothing else is left out on purpose. Paid data is ready and waits for a DataForSEO login. |
