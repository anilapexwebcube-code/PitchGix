# Site audit: paid data (backlinks and rankings)

The Site audit's "Rankings and backlinks" part is built and switched off. It reads DataForSEO, which is pay as you go (money added to the account, no monthly plan needed for these calls).

## Switch it on

1. Make a DataForSEO account and add funds. The API login and password are on their dashboard (API Access).
2. In Vercel (and the worker's `.env`, if the worker runs), set:
   - `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD`
   - `DATAFORSEO_LOCATION`: where rankings are checked, a DataForSEO location name such as `India` or `Jaipur,Rajasthan,India` (default `India`)
   - `DATAFORSEO_LANGUAGE`: default `en`
3. Redeploy. The audit's Settings tab then shows "Switched on", and every crawl fills in the part.
4. Before trusting it, run one crawl and compare the numbers with DataForSEO's own dashboard: the field names below come from their docs and have not been checked against a live answer yet.

## What one crawl asks for

| Call | Endpoint | What it gives |
| --- | --- | --- |
| 1 | `POST /v3/backlinks/summary/live` | backlinks, referring domains, rank (0 to 100 with `rank_scale: one_hundred`), broken backlinks |
| 1 | `POST /v3/backlinks/referring_domains/live` | the 10 strongest linking sites |
| up to 5 | `POST /v3/serp/google/organic/live/advanced` | the top 20 on Google mobile for each search, one search per call |

Searches come from the audit's Settings ("Searches to check"), or else the top 5 Search Console searches. Their docs show an example price of $0.024 a request plus a small amount per row for Backlinks; check `https://dataforseo.com/pricing` for SERP and the current prices before switching on.

## Code

- `src/lib/site-audit/market.ts`: the calls, `marketEnabled()`, `competitorsOf()` (sites in the top 10 for the most searches).
- `src/lib/site-audit/run.ts`, phase `market`: runs after the Google phase, only when switched on.
- `src/components/site-audit/visibility.tsx`, `MarketView`: the report part; the client link, PDF and Word show it only when it holds data.
