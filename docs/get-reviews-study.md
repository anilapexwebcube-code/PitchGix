# Get reviews: what the Rank Networks tool does, and what PitchGix built

Studied in December 2026 from the public JavaScript of `app.ranknetworks.com` (REA, `GetReviews` page and its API
calls), the feature page and two help guides. Nothing was created, sent or paid for in their app.

## Their tool (one page per business)

| Part | What it does |
| --- | --- |
| Review link | Opens Google's review box; copy button; QR code as PNG, for the link or the request page |
| Request page | The customer picks a face. Every path offers the Google link; a bad pick also opens a private note to the owner |
| Ask by email | Name, email, optional personal line that is checked against Google's rules; daily counter; one request a month per customer |
| Text and WhatsApp | A ready message that opens in the user's own phone |
| Customers | Add one, import a CSV (5,000 rows, 3 MB, checked first), or Zapier through a secret address |
| Automation | First email 0 to 14 days after the job, at 10 am; one reminder after 1 to 30 days; daily limit 1 to 200; replies-to; logo; previews |
| Numbers | Customers asked, likely reviews, reviews this month, typical time to review |
| Matching | Same first name and last initial, asked within the 30 days before the review |
| Log | Who was asked, how, and which review likely came from it |

Not visible from outside: the exact look of their request page, their email texts, and their server code. Those parts
are PitchGix's own.

## PitchGix

| Part | Where |
| --- | --- |
| Pages | `/gmb/get-reviews`, `/gmb/get-reviews/[clientId]`; public `/r/ask/<token>` |
| Rules (times, dates, matching, wording), tested | `src/lib/gmb/asks/rules.ts`, `rules.test.ts` |
| Data and lists | `src/lib/gmb/asks/store.ts`; tables `gmb_review_asks`, `_customers`, `_requests`, `_notes` (migration 0020) |
| Sending, automation, stops, likely reviews | `src/lib/gmb/asks/work.ts` (`asksTick` runs in the cron and the worker) |
| Emails | `src/lib/gmb/asks/mail.ts` |
| Address for other tools | `POST /api/gmb/review-hook/<token>` with `name`, `email`, `phone`, `jobDoneAt`, optional `timezone` |

## Choices worth knowing

- **Emails go out from the user's own mailbox**, with the business's name as the sender. They count towards that
  mailbox's daily limit, together with campaigns. They are left out of the outreach numbers on the dashboard.
- **One do-not-contact list.** Someone who unsubscribes from a review request gets no campaign emails either, and the
  other way round.
- **Google's rules are built in:** everyone gets the same words and the same link, nothing is offered for a review, and
  unhappy customers are never sent elsewhere instead.
- **Automatic emails go out between 10 am and 8 pm** where the customer is, at most about one a minute.
- **Likely reviews need the reviews to be read.** That happens in the Reviews tool, by the extension or from a connected
  Google profile. Google Maps rounds dates, so such a review only counts when it was first seen after the request.
- Links stay on PitchGix's own address; a custom domain was put off earlier.
