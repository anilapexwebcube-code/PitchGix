# Birdeye view: study and build notes

Studied on 24 Dec 2026: Rank Networks' public page code (read with REA), its help guide and the pictures in it.
Their live page was opened on 25 Dec 2026. The account had no connected profile, so the tables were empty: the tabs, days,
alert history (180 days) and messages were seen, the rows were not.

## What their tool does

| Part | What it does |
|---|---|
| Business table | One row per connected profile: status on Google, views, calls, website clicks, directions, rating, map rank, audit score, to-dos. 7, 30, 60 or 90 days against the same number of days before |
| Filters | Six ready ones and a builder: up to 6 conditions, all or any, saved by name, at most 20 |
| Workspaces | The user's own groups of businesses, also used on the business list and the reviews page |
| Search Console tab | Every website's clicks, impressions, click rate and position, with the top search |
| Alerts tab | Profiles with a problem now, and a history: suspended, status, back to normal, numbers that fell |

Rules from their guide: status is checked about once an hour; an alert goes out when a profile is suspended, disabled,
loses its verification or access, and once when it is back; the last 7 published days are compared with the average
week of the 4 weeks before, and a fall of 30% or more counts; under 5 actions or 50 views a week is left out.

## What PitchGix does differently

- Businesses do not need a Google connection to be listed. Without one, the table shows rating, reviews, map rank,
  audit score and to-dos. Google's columns appear once at least one profile is connected.
- To-dos come from PitchGix's own tools, and only from the tools the user has.
- "Not found" and "no access" have to be seen twice, 10 minutes apart, before anybody is told.
- At most one alert about falling numbers per business in 7 days.
- Members see their own businesses. Admins see everyone's, with "Added by". A business can only be in a workspace of
  the user it belongs to.

## Where it is

| What | File |
|---|---|
| Page and actions | `src/app/(app)/gmb/birdeye/` |
| Components | `src/components/gmb/birdeye/` |
| Table data, alerts, saved filters | `src/lib/gmb/birdeye/list.ts` |
| Hourly look at Google | `src/lib/gmb/birdeye/health.ts`, run by the cron route and the worker |
| Status, late days, falls | `src/lib/gmb/birdeye/google-rules.ts` |
| Filters | `src/lib/gmb/birdeye/filters.ts` |
| Search Console | `src/lib/gmb/birdeye/search-console.ts`, `console-rules.ts` |
| Workspaces | `src/lib/gmb/birdeye/workspaces.ts` |
| Tables | migration `drizzle/0024_birdeye.sql` |

## Before it is live

1. `npm run db:migrate` (0024). All businesses and Reviews need it too: they show the workspaces.
2. For status, numbers and alerts: Google's approval, the My Business Verifications API switched on, and
   `GBP_API_ENABLED=1`. See `google-business-profile.md`.
3. Search Console works without that approval: it uses the Google sign-in of Site audit.
