# Business accounts: study of Rank Networks' Business profiles and what PitchGix built

Studied December 2026: the page at `app.ranknetworks.com/business-profiles` (signed in, nothing
connected or saved) and its public JavaScript (`BusinessProfiles-*.js`, `ConnectInvite-*.js`), read
with REA (`rea-agents analyze-javascript-application`) and prettified. Everything below is from that
code or the page. Where their server decides something the client code does not show, it says so.

## How their tool works

1. **Connect Google accounts.** "Connect" sends the user to Google's sign-in. The account comes back
   in a list: email, "Needs reconnecting" when Google stopped answering, "N profiles added", or
   "Connected {date}, nothing added yet". Disconnect asks first and says the account can be connected
   again at any time.
2. **Profiles of one account.** Choosing an account reads every location it manages from Google
   ("Reading locations from Google"). A search box filters them. "Add all" adds every profile, or every
   profile the search found. An account Google refuses shows its own error line.
3. **The table.** Location (name, category, a chip when not open, the Google account it is under),
   Address (or "Service-area business" / "No address on the profile"; phone, website, Maps link),
   Verified (Yes / No / -), Added (a tick box). Ticking adds the profile as a business. Unticking asks
   first: nothing changes on Google, the business keeps its scans and audits, and the row stays marked
   Removed with Add back.
4. **Client invite.** A link a client opens to connect their own Google account, without a password
   being shared. It can be copied or emailed with a note, and works for 30 days. The client sees a page
   with one "Connect with Google" button, then a thank-you page.

Their API (base `/api/auth/google-business`): `GET /status`, `POST /connect`,
`POST /connections/:id/disconnect`, `GET /connections/:id/locations`, `POST /connections/:id/add`,
`GET /invite`, `POST /invite/send`, `GET /invite/:token/start`, and `DELETE /api/businesses/:id`.

Not visible in their client code: how their server decides "verified". PitchGix uses Google's
`metadata.hasVoiceOfMerchant` (the owner can manage the profile and it is in good standing).

## What PitchGix built

| Rank Networks | PitchGix |
| --- | --- |
| Google accounts list, connect, disconnect, needs reconnecting | Same. Tokens are encrypted; Disconnect also asks Google to forget the permission. |
| Locations per account, search, Add all | Same, up to 50 accounts and 2,000 locations per account. |
| Tick to add, untick with Removed / Add back | Same. Adding re-reads the location from Google, then matches or creates the business in Businesses by Place ID. |
| Client invite link, copy, email with a note, 30 days | Same. The email goes from the user's own mailbox. "Make a new link" ends the old one. |
| Client connect and thank-you pages | `/r/connect/<link>` and `/r/connect/done`. The user is notified when a client connects. |
| Billing packages (Stripe plans with monthly credits per tool) | Monthly packages for each team on the Credits page. |
| Report domain (white-label domain for reports and links) | Left for later, as asked on 23 Dec 2026. |

Privacy: a member sees only their own Google accounts, invite link and profiles; an admin sees all
(checked in `npm run selftest`).

## Files

- Page: `src/app/(app)/gmb/businesses/google/` (`page.tsx`, `profiles.tsx`, `actions.ts`)
- Server: `src/lib/gmb/gbp.ts`, sign-in `src/lib/gmb/gbp-oauth.ts`, rows `src/lib/gmb/gbp-rows.ts` (+ test)
- Client pages: `src/app/(report)/r/connect/`
- Tables: `gbp_connections`, `gbp_locations`, `gbp_invites` (migration `0018_gbp.sql`)

## Switching it on

1. Run the migration: `npm run db:migrate`.
2. Google approves Basic API Access (see `docs/google-business-profile.md`, Part A).
3. Set `GBP_API_ENABLED=1` in Vercel and redeploy. Until then the page explains what is missing.
