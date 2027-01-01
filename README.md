# PitchGix

Pitch, negotiate, publish: a self-hosted cold-email tool for guest-post / PR outreach. It is built for a team of 1–5 people sending a few hundred emails a day from their own mailboxes.

- **Mailboxes.** You can connect Gmail / Google Workspace, Outlook / Microsoft 365, Zoho, Hostinger or any SMTP/IMAP server.
  - Google and Microsoft can connect by OAuth. Any mailbox can also connect by SMTP + IMAP.
  - Each mailbox has its own daily limit, sending window, timezone, random gap between emails, warm-up ramp and signature.
- **Contacts.** You can import CSV / Excel, including the export of the *Contact Details Finder* extension, whose columns are detected automatically.
  - Duplicates are merged and the do-not-contact list is applied.
  - You can use lists, tags and custom fields.
- **Templates and sequences.** You can use `{{variables|fallback}}` and `{Hi|Hello}` spintax, with a live preview.
  - A sequence has a first email plus follow-ups. A follow-up can go as a reply in the same thread.
  - Test emails can be sent from the editor.
- **Campaigns.** A campaign rotates across mailboxes. Follow-ups stay on the mailbox that sent the first email.
  - You can stop on reply, stop the whole domain on a reply, and skip contacts who are active in another campaign.
  - Campaigns can be paused and resumed.
- **Tracking.** Opens, link clicks, replies, auto-replies, bounces and unsubscribes are recorded, and each contact gets a timeline.
  - Opens and clicks from bots or pre-loads are flagged and left out of the rates.
- **Compliance.** Each email can carry an unsubscribe link and the `List-Unsubscribe` + `List-Unsubscribe-Post` one-click headers.
  - It can also carry your postal address.
  - The do-not-contact list (emails or whole domains) is checked before every send.

## How it runs

The web app is the interface plus the tracking / unsubscribe links. The **sending engine** sends due emails, checks the inboxes for replies and bounces, and closes finished campaigns. The engine runs one of two ways:

| Where | How the engine runs |
|---|---|
| Your PC or a server | `npm run worker` - runs the engine every 10 s |
| Vercel / serverless | A cron service calls `/api/cron` every 2-5 minutes (see Production hosting) |

- **One run at a time.** A lease in the database stops two runs from overlapping, whichever way they are started.
- **Engine status.** Settings shows when the engine last ran; an active campaign warns you when it has not run for 10 minutes.

## First start (local)

You need Node.js 20 or newer.

```powershell
npm install
```

```powershell
npm run setup
```

```powershell
npm run db:start
```

Leave `db:start` running: it is a local PostgreSQL in `.data/pg`. Then, in a second terminal:

```powershell
npm run dev:all
```

1. Open http://localhost:3000. The first visit asks you to create the admin account.
2. **Mailboxes → Add mailbox.** Connect a mailbox and send yourself a test email.
3. **Settings.** Fill in the company name and postal address (used in the email footer) and the tracking domain (see below).
4. **Contacts → Import.** In Contact Details Finder, turn on the **Best email** and **Emails** export columns first. By default it exports only the Domain column.
5. **Campaigns → New campaign.** Write the emails, add a list, then press **Start**.

### Testing without sending real email

```powershell
npm run test-mail
```

- **What it is.** A local SMTP server on `127.0.0.1:2525` that only saves emails to `.data/test-mail/*.eml`.
- **Using it.** Add a mailbox with provider **Other**, SMTP host `127.0.0.1`, port `2525`, SSL off, any password and no IMAP.
- **Testing bounces.** Addresses starting with `bounce` are rejected with 550.

```powershell
npm run selftest
```

This checks templates, schedule windows, the reply / auto-reply / bounce rules and what they do to campaigns. It creates and then deletes its own test rows.

```powershell
npm run e2e:compose
npm run e2e:inbox
```

These check Compose (sending, refusals) and the inbox (drafts, files, send later, undo, folders, labels, snooze, search). They need `npm run test-mail` running and refuse any database that is not local.

```powershell
npm run e2e:credits
```

This checks the credits of users: the move to a balance for each team (migration 0040) and then for each user (0041), links, audits, map scans, packages, payments, refunds and the automatic top-up. Stripe is played by the script, so nothing is charged. It makes its own local database and drops it again.

## Pricing page

`/pricing` is public and shows the packages, credits and prices that an admin sets on **Credits → Users and prices**. A change there shows on the page at once. Visitors sign in before they buy; there is no public sign-up. How it works in detail: [docs/pricing-page.md](docs/pricing-page.md).

## Connecting mailboxes

### Gmail / Google Workspace

There are two ways to connect.

**1. App Password (SMTP/IMAP).** This is the quickest.
- Turn on 2-Step Verification on the Google account.
- Create an App Password and use it with the "Gmail / Google Workspace" preset.

**2. OAuth (Gmail API).** It is free: the Gmail API Standard Tier needs no billing account. Exact steps for a personal @gmail.com account are on **Settings → Google OAuth app**. In short:
- Audience **External**. "Internal" exists only for Workspace.
- Publish the app to **In production** without submitting it for verification. Google allows this for personal use by you and people you know; you click through the "unverified app" screen once.
- In "Testing", logins expire every 7 days.

For a Workspace account, do this once per workspace:
1. In Google Cloud Console, create a project and enable the **Gmail API**.
2. Set up the OAuth consent screen.
   - Choose **Internal** if every mailbox is in your own Workspace.
   - With **External** left in *Testing*, refresh tokens expire after 7 days, so mailboxes disconnect weekly. The `gmail.readonly` scope (needed to find replies) is a restricted scope and needs Google's verification before the app can be published.
3. Go to Credentials → OAuth client ID → **Web application**. Add the redirect URI shown in **Settings → Google OAuth app**: `APP_URL/api/oauth/google/callback`.
4. Paste the Client ID and secret into Settings. Then use **Mailboxes → Add mailbox → Google (OAuth)**.

### Outlook / Microsoft 365 (OAuth)

1. Go to Azure portal → Microsoft Entra ID → App registrations → New registration.
2. Add a redirect URI with platform **Web**: `APP_URL/api/oauth/microsoft/callback`.
3. Under Certificates & secrets, create a new client secret.
4. Under API permissions → Microsoft Graph → Delegated, add `Mail.Send`, `Mail.ReadWrite`, `User.Read` and `offline_access`.
5. Paste the IDs into **Settings → Microsoft OAuth app**.

### Zoho, Hostinger, cPanel, any other host

Use SMTP / IMAP with the presets, or with "Other". IMAP is optional, but without it replies and bounces cannot be detected.

## No-domain mode (sending from a free Gmail)

When the app's address (`APP_URL`, or the tracking domain in Settings) cannot be reached from the internet, PitchGix switches to no-domain mode on its own. Localhost and private networks count as unreachable.

- **No tracking.** Emails go out without the open pixel and without click redirects, and links stay as written. Tracking links pointing at localhost would simply be broken.
- **Unsubscribe by reply.**
  - The footer says *reply "unsubscribe"*, and the `List-Unsubscribe` header is a `mailto:` address (RFC 2369).
  - Replies like "unsubscribe" or "please remove me" put the contact on the do-not-contact list and stop all their sequences.
  - They appear under **Replies → Asked to stop**.
- **Still tracked.** Replies, auto-replies and bounces are still tracked, because they come from the inbox.

**Checks that run in every mode:**
- **Mail server check.** Contacts whose email domain has no mail server (no MX record and no A/AAAA record, per RFC 5321) are marked *invalid* on import and before every send, so they never bounce. Gmail can block an account from sending for up to 24 hours after many bounces. There is also a **Check mail servers** bulk action on the Contacts page.
- **Inbox tips.** The editor's preview flags link shorteners, images, too many links, impersonal text and shouty subjects. These are common outreach practice, not Google rules.

**Free Gmail facts (Google's own pages):**
- A personal Gmail can send at most 500 emails a day (https://support.google.com/mail/answer/22839).
- Gmail's program policies forbid using Gmail to send spam or unsolicited commercial mail. Keep the volume low and every email genuinely personal, and preferably use a separate Gmail account for outreach.

## Tracking domain (needed for open/click tracking)

- **Why.** Open pixels, click links and unsubscribe links point to `APP_URL`, or to the **tracking domain** in Settings. Recipients must be able to reach that address, so `localhost` only works for testing. The app shows a warning while it is set to localhost.
- **Setup.** Point a subdomain such as `track.yourdomain.com` (CNAME or A record) at the server running the web app, and serve it over https.
- **Quick public URL for testing.** Run a tunnel such as `cloudflared tunnel --url http://localhost:3000` and put the URL it prints into `APP_URL` or the tracking domain.

## Deliverability: what the official rules say

**Google's email sender guidelines** (https://support.google.com/mail/answer/81126):
- Every sender to Gmail needs SPF or DKIM and must keep the spam rate in Postmaster Tools below 0.3%.
- Senders of more than 5,000 messages a day to Gmail also need SPF, DKIM and DMARC. Their marketing messages need one-click unsubscribe, and Google asks them to keep the spam rate below 0.10%.
- The app's **Domain health** check (on each mailbox page) reads your MX, SPF, DKIM and DMARC records.

**Google Workspace sending limits** (https://support.google.com/a/answer/166852):
- 2,000 messages per user per day (500 for trial accounts) and 2,000 unique external recipients per day.
- After hitting a limit, the user cannot send for up to 24 hours. Limits are counted over a rolling 24 hours.

**Practical volume:**
- About 30–50 cold emails a day per mailbox is common industry practice, not an official limit.
- For 300–400 a day, use several warmed-up mailboxes. The app's warm-up ramp raises each mailbox's daily limit step by step.

## Production hosting (Vercel + Supabase + cron-job.org)

1. **Database: Supabase.** Create a project. In **Connect**, copy the **Transaction pooler** URI (port 6543; the shared pooler works over IPv4, which Vercel needs) and put your database password in it.
2. **Tables.** Locally, set `DATABASE_URL` to that URI and run `npm run db:migrate`. It switches to the session port (5432) by itself for migrations.
3. **App: Vercel.** Import the GitHub repo. `vercel.json` runs the functions in Mumbai (`bom1`), next to a Supabase project in `ap-south-1`; change both together if you move the database. Environment variables:
   - `DATABASE_URL` - the pooler URI
   - `APP_SECRET`, `ENCRYPTION_KEY` - new random values (see `.env.example`)
   - `CRON_SECRET` - at least 16 random characters
   - `APP_URL` - optional; defaults to the project's production `*.vercel.app` address
  - `DATABASE_CA` - recommended: the database's certificate, so the app can tell the real server from a fake one. In Supabase, download it under Database settings → SSL Configuration, and paste its text (one line, `\n` for the line breaks). A wrong certificate stops the app from reaching the database; remove the variable to go back.
4. **Engine: cron-job.org.** Create a job that calls `https://<your-app>/api/cron?key=<CRON_SECRET>` every 3 minutes. `vercel.json` also has one daily Vercel cron as a backup (Hobby plans allow daily crons only).
5. Open the app, create the admin account, then Settings → Sending engine should show a recent run.

Each `/api/cron` call works for at most 25 s, so it stays inside cron-job.org's request timeout and the function limit. After it has answered, the same call starts map rank grid scans that are due and goes on with unfinished ones.

### Report domains (optional)

A user can have client reports open at `report.their-agency.com` (Profile → Report branding). They add one CNAME record; PitchGix checks it and switches the domain on.

- **`REPORT_DOMAIN_TARGET`** - what that record points at. Empty means the host of `APP_URL`. On Vercel, use the CNAME value the project shows under Settings → Domains.
- **On Vercel, each domain also has to be added to the project.** With `VERCEL_API_TOKEN` and `VERCEL_PROJECT_ID` (and `VERCEL_TEAM_ID` for a team) PitchGix adds and removes it by itself. Without them, an admin adds it by hand under Settings → Domains; the user's card says so.
- **On your own server**, the proxy in front of the app has to accept these hosts, get a certificate for each, and pass the `Host` header on.
- The certificate is made by the hosting. The cron or the worker looks again every few minutes until the domain answers, then once a day.
- On a report domain only reports open; the app and its sign-in do not.

Run `npm run db:migrate` again whenever a new migration is added. Keep `ENCRYPTION_KEY` safe: if it is lost, every mailbox must be connected again.

Free tier notes, from the providers' own pages:
- Vercel Hobby is for personal, non-commercial use; Pro is the paid plan.
- Supabase Free: 500 MB database, paused after a week with no activity (the cron keeps it active), no automatic backups.

## Limits to know

- **Open tracking is an estimate.** Some apps block images (missed opens). Others, such as Apple Mail Privacy Protection, pre-load them, which looks like an open. Clicks and replies are the reliable signals.
- **Reply detection needs inbox access.** It needs IMAP, the Gmail API or Microsoft Graph, and runs every *Inbox check* minutes (Settings).
- **Google and Microsoft OAuth were not tested against live accounts during development.** Test them with your own app credentials before relying on them. SMTP/IMAP sending, tracking, unsubscribe and bounce handling were tested end-to-end with the local test server.

## Project layout

```
src/app/(app)/    pages: dashboard, campaigns, contacts, lists, templates, replies, mailboxes, do-not-contact, team, settings
src/app/t, src/app/u   open / click tracking and unsubscribe endpoints (public)
src/lib/engine/   sending engine and inbox sync (used by the worker)
src/lib/mail/     SMTP/IMAP, Gmail API and Microsoft Graph adapters
src/db/           Drizzle schema; migrations in drizzle/
worker/           the background worker
scripts/          setup, local database, migrations, test mail server, self-test
```
