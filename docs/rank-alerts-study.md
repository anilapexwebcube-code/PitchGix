# Rank alerts: study and build notes

Studied on 25 Dec 2026: Rank Networks' public app code (read with REA), its feature pages, its help guides and one picture
of the Alerts tab. **Their screens behind the sign-in were not opened**: the sign-in did not work from this network (see
the end). What their server does with the numbers cannot be read from outside; where that matters it says so below.

## What their tool does

| Part | What it does |
|---|---|
| Set-up (`/rank-alerts`) | Connect Search Console, pick a website and a country, tick up to 50 keywords (5 on the free plan) from the top searches of the last 90 days or type them, pick 3, 5, 10 or 20 places, email or in the app |
| Keywords | Position, change over 1, 3, 7 and 30 days, trend, page, views and clicks of 28 days; how many keywords are in the top 3, 10, 20 and 100; a chart of position groups |
| History | Up to 16 months for a keyword, the pages Google showed, every day, CSV |
| Overview | 7, 28 or 90 days against the days before, last month and last year; clicks and views by day; months next to a year before; brand and other searches; notes and Google's own updates on the chart |
| Searches and pages | Winners and losers, pages with their searches, pages that compete for one search |
| Order in the list | Names and tags for websites and keywords, changes to many at once, up to 1,000 keywords |
| Alert rules | Crossed the top 3, 10 or 20; moved by a number of places against 7 days before; wrong page; split between pages; vanished; new position. Email, Slack, in the app |
| Map alerts | Per scheduled scan, off at first: visibility falls by a percent, top 3 share rises, average rank gets worse |
| Slack | Several named channels, each with its own websites and kinds of alert, a test, a pause |

Rules from their guide: a change has to hold for two days; one email a day at most; Google is about two days late.

## Decisions of our own

Their guide does not give the exact sums, so these are PitchGix's:

- **Held for two days**: both days are compared, each with its own day a week before, so one odd day never makes an alert.
- **Split**: two or more pages with at least a fifth of the views each in 7 days, and at least 10 views.
- **Vanished** also tells when the keyword is back.
- One thing per keyword and day: "Entered the top 10" is not told a second time as "Moved up 7 places".
- The past is read once and makes no alerts. They start with the next day Google publishes.
- One message per website in 23 hours, for email, Slack and the bell together. Map alerts come right after the scan.
- Map scans are compared only over exactly the same points, and only when at least 80% of the points were measured.
- "Top 3 share rises" counts percentage points, not percent.

## What PitchGix does differently

- Set-up is one page with a summary at the side, not three pages. It can also follow only mobile or only desktop.
- 50 keywords ticked at the start, 1,000 per website, for everyone with the tool.
- All alerts of all websites and map scans in one list, besides the list of each website.
- Email goes from the user's own mailbox, as everywhere in PitchGix. Without one, the switch says so.
- Members see their own websites. Admins can look at anyone's, with "Added by".

## Extra, for a local SEO team

- **Map and web side by side**: link a website to a business, and its latest map scans stand next to the web positions, with
  what to do for each keyword. Keywords of map scans can be followed with one click.
- **Chances**: searches in places 4 to 20 with the extra clicks place 3 would bring, searches with few clicks for their place,
  and new searches. One click follows them.
- **Local searches**: "near me", the city and areas on their own. The words can be changed, like the brand words.
- **Client report** as PDF, Word and a link without sign-in (off at first, one token per website, not listed by search engines).
- **Weekly summary** on Mondays, by email and Slack.
- **Is the page in Google?** for the page of a keyword (Google's URL Inspection).

How the sums work:

- "Extra clicks" uses the website's own click rate at place 3. With too few searches there, no number is shown. It is an estimate.
- Google hides rare searches. Their clicks stand apart as "Kept private by Google" and are never guessed.
- Google's updates are read from its public status page. If that fails, the chart shows without them.
- The overview is read from Google when the page opens and kept, so a second look is quick. If Google does not answer, the last
  numbers stay with the reason.
- A Slack channel that fails five times in a row is paused.

## Where it is

| What | File |
|---|---|
| Pages and actions | `src/app/(app)/gmb/rank-alerts/` |
| Components | `src/components/gmb/rank/` |
| What counts as a change (tested) | `src/lib/gmb/rank/rules.ts` |
| Reading Search Console | `src/lib/gmb/rank/search-console.ts` |
| Checks every 8 hours, messages, map scans | `src/lib/gmb/rank/work.ts`, run by the cron route and the worker |
| Data for the pages | `src/lib/gmb/rank/store.ts` |
| Overview: reading, sums (tested), Google's updates | `src/lib/gmb/rank/overview.ts`, `overview-rules.ts`, `updates.ts` |
| Client report, PDF, Word | `src/lib/gmb/rank/report.ts`, `docx.ts`, `src/app/api/gmb/rank-pdf`, `rank-docx`, `src/app/(report)/r/rank`, `rank-print` |
| Google sign-in | `src/lib/gmb/rank/oauth.ts`, the same account and redirect address as Site audit |
| CSV | `src/app/api/gmb/rank-csv/route.ts` |
| Switch (React Bits) | `src/components/reactbits/SquishSwitch.tsx` |
| Tables | migrations `drizzle/0027_rank_alerts.sql` and `drizzle/0028_rank_overview.sql` |

## Before it is live

1. `npm run db:migrate` for 0028, right before the new code goes live (0027 is on the live database since 26 Dec 2026). 0028 turns
   each saved Slack address into a channel and removes the old column, so the older code's rank pages stop working after it.
2. The Google sign-in in Settings, with the Google Search Console API switched on. Site audit uses the same one.
3. Members: tick "Rank alerts" for their team. Admins have it at once.

Tested on a local database with made-up Google answers. Not yet tested with a real Search Console account.

## Why their sign-in failed here

The internet provider answers every question about `supabase.co` with an address of its own (also when Google's or
Cloudflare's name servers are asked), so the browser never reaches their sign-in server. Over encrypted DNS the real
address comes back and the server answers. The password and the browser are not the cause.
