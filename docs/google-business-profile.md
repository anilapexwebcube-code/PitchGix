# Businesses, phase 2: connecting Google Business Profiles

Phase 1 of the Businesses hub (`/gmb/businesses`) works without Google. A business is a row in
`gmb_clients`, and its map scans and audits are joined to it by Google's Place ID or CID.

Phase 2 lets a user connect the Google account that manages a profile. That brings in:

- **Locations to add:** every location the account manages. The user ticks the ones to add.
- **Google numbers:** profile views, calls, website clicks and direction requests, by day.
- **Full visibility score:** the customer-actions half of the score, 0 to 50.
- **Reviews:** every review of the profile, and replies posted to Google after the user presses Send.
- **Client invite link:** a client can connect their own profile without sharing a password.

**Built so far (December 2026):** the **Business profiles** page (`/gmb/businesses/google`). It connects
Google accounts, lists their locations, adds ticked ones to Businesses, removes them again, and has the
client invite link (`/r/connect/<link>`). The study it is based on is in `docs/business-profiles-study.md`.
It stays switched off until `GBP_API_ENABLED=1` is set, because Google refuses every call until it
approves the project. A connected profile is then used in three places:

- **All businesses:** a "Google connected" mark on the business.
- **A business's page:** views, calls, website clicks and direction requests for the last 28 days against
  the 28 before, and the customer-actions half of the visibility score (with the map half: out of 100).
- **AI review replies:** a "Your profiles" tab with the profile's newest reviews (up to 100) and every owner
  reply. "Post on Google" sends the reply after a confirm; nothing is posted without it. Each post is in
  the audit log.

Left for later (asked 23 Dec 2026): plan packages and a custom report domain.

---

## Part A: what you do (Google side)

### 1. Use the Google Cloud project you already have

Use the project whose OAuth client is in PitchGix **Settings → Google** (the one Gmail mailboxes use).
In **APIs & Services → Library**, enable these five:

| API | What it gives |
|---|---|
| My Business Account Management API | The accounts a user manages |
| My Business Business Information API | The locations, with their Place ID |
| Business Profile Performance API | Views, calls, clicks, direction requests |
| My Business Verifications API | Whether a profile is verified, suspended or disabled (Birdeye view and its alerts) |
| Google My Business API (v4) | Reviews and review replies |

These APIs cost nothing, and no billing account or card is needed.

### 2. Apply for Basic API Access

Google keeps the quota of these APIs at **0** until it approves the project.

1. Check that you meet the conditions:
   - You manage a Google Business Profile, yours or a client's, that is **verified and active for 60 days or more**.
   - That profile lists a **website** for the business.
   - You apply from an email that is an **owner or manager** of that profile.
   - The email's domain matches the website's domain, e.g. you@apexwebcube.com for apexwebcube.com.
2. Open the [GBP API contact form](https://developers.google.com/my-business/content/prereqs) and choose
   **Application for Basic API Access**. Give the Cloud project number and describe the use:
   "an agency tool that shows our clients' profile numbers and lets us reply to their reviews".
3. Google answers within about **14 days**.
4. To check whether you are approved: **APIs & Services → My Business Business Information API → Quotas**.
   **0 per minute** means not approved yet. **300 per minute** means approved.
   Do not ask for a quota increase while it shows 0. That is a different form, and Google refuses it.

### 3. Add the scope to the OAuth consent screen

In **APIs & Services → OAuth consent screen → Data access**, add
`https://www.googleapis.com/auth/business.manage`.

Google treats it as a sensitive scope, so it has to verify the app. The verification asks for:

- the **privacy policy** at `/privacy`. Before you submit, add a paragraph on Business Profile data: what is read, why, how long it is kept, and how to disconnect.
- a short **video** that shows the sign-in and what the app does with the data.
- the authorised **domain**: `pitchgix.vercel.app` or your own domain.

Until verification finishes, only the **test users** listed on the consent screen can connect, up to 100 of them.
That is enough for your own team.

### 4. Add the redirect address

In **Credentials → your OAuth client → Authorised redirect URIs**, add:

```
https://<your app address>/api/oauth/google/callback
```

This is the same address Gmail and the site audit's Search Console use, so it is probably there already.
One address serves every Google sign-in in PitchGix; a signed value in the sign-in says which one it is.

---

## Part B: what gets built after approval (code side)

Build this only once the quota shows 300. It can't be tested before that.

### Database (one new migration)

```sql
-- one Google account a user connected; the refresh token is encrypted with src/lib/crypto.ts
CREATE TABLE gbp_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  google_email text NOT NULL,
  refresh_token_enc text NOT NULL,
  status text NOT NULL DEFAULT 'ok',          -- ok | reconnect
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, google_email)
);
-- a location the user ticked; joined to a business by its Place ID
CREATE TABLE gbp_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES gbp_connections(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_name text NOT NULL,                 -- accounts/123
  location_name text NOT NULL,                -- locations/456
  client_id uuid REFERENCES gmb_clients(id) ON DELETE SET NULL,
  place_id text NOT NULL DEFAULT '',
  title text NOT NULL,
  synced_at timestamptz,
  UNIQUE (owner_id, location_name)
);
-- one number per day, kept so months can be compared without asking Google again
CREATE TABLE gbp_daily_metrics (
  location_id uuid NOT NULL REFERENCES gbp_locations(id) ON DELETE CASCADE,
  day date NOT NULL,
  metric text NOT NULL,
  value integer NOT NULL,
  PRIMARY KEY (location_id, day, metric)
);
```

Add `gbpConnections` and `gbpLocations` to `ownerOf` in `src/lib/scope.ts`, so every query is limited to the owner.
An admin sees everything.

### Pages and routes

1. **`/api/oauth/gbp/start` and `/api/oauth/gbp/callback`**
   - Use a separate consent with only `business.manage`, `access_type=offline` and a `state` cookie, the same pattern as `src/lib/mail/oauth.ts`.
   - Save the encrypted refresh token in `gbp_connections`.
2. **`/gmb/businesses/google`**
   - Shows the connected accounts.
   - Lists each account's locations (`listLocations`) with a tick box.
   - Ticking a location saves it in `gbp_locations`. It links to the business with the same Place ID, or creates one.
   - Has a **Disconnect** button. It revokes the token at `https://oauth2.googleapis.com/revoke` and deletes the connection's rows.
3. **Daily sync**, in the existing `/api/cron`:
   - For each location, call `fetchDailyMetrics` for the last 7 days and upsert the rows. Google's numbers are about 3 days late.
   - A 401 sets the connection's status to `reconnect`. The business page then shows **Reconnect Google**.
4. **Business overview:**
   - Replace the "Coming soon" card with the last 30 days against the 30 days before.
   - Show the customer-actions half from `actionsScore(totals(...))`.
5. **Reviews:**
   - AI review replies lists reviews from `listReviews` when the business is connected.
   - **Post to Google** calls `replyToReview` only after the user presses it, and writes an audit-log entry.
6. **Client invite link:**
   - A signed link that is valid for 30 days, made with `randomToken`. Store only a hash of it.
   - The client signs in with Google on a public page. Their connection is saved under the inviting user.

### Rules to keep

- Nothing is posted or changed on Google by itself. Every write is a button the user presses.
- Tokens are encrypted in the database and never sent to the browser, logged or put in a URL.
- A member sees only their own connections, locations and numbers. An admin sees all of them.
- Disconnecting deletes the connection's tokens, locations and stored numbers. Scans and audits stay.
- Set `GBP_API_ENABLED=1` in Vercel only after approval. With it unset, the app shows "Coming soon".

---

## Checklist

- [ ] Five APIs enabled in the Cloud project
- [ ] Basic API Access form sent (date: ______)
- [ ] Quota shows 300 per minute
- [ ] `business.manage` added to the consent screen; your team added as test users
- [ ] Privacy page updated, app verification sent
- [ ] Redirect URI `/api/oauth/google/callback` present
- [x] Business profiles page built (migration 0018: run `npm run db:migrate`)
- [x] Google numbers, score and review replies built
- [ ] `GBP_API_ENABLED=1` set in Vercel
