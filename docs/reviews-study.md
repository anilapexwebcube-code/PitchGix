# Reviews: how Rank Networks does it, and what PitchGix built

Studied December 2026 from the public JavaScript of app.ranknetworks.com (read with REA, `rea-agents` 7.1.0) and from Google's
own Business Profile API pages. No request was sent to their servers with anyone's account. What the code does not show is
listed as such below.

## How their tool works

1. **`/reviews`** is one list of the reviews of every connected profile, newest first: four totals (businesses, reviews,
   unanswered, replies to approve), filters by business, rating and unanswered, and a reply box on each review.
2. **`/businesses/:id/reviews`** is the working page: list filters (all, needs reply, 5 stars, 1 to 3 stars, edited, deleted),
   refresh, CSV, and a side column with the average, the reply rate and reviews per month.
3. **Autopilot.** The owner picks a star floor, a tone, a language, and whether replies under the floor wait. New reviews at or
   above the floor are answered within half an hour. Waiting replies can be emailed with three versions to choose from, one
   email per review or one a day; a link works once, for seven days.
4. **Templates** with fill-ins (first name, business, service, city) and optional parts in square brackets.
5. **Bulk replies**, up to 20 at a time, from the review or a template, read before they are posted.
6. **History.** Edited reviews keep the earlier version, deleted ones keep a copy.
7. **Reply status**: live, being checked by Google, or refused with a reason.
8. **Turn into a post**: a 4 or 5 star review with text becomes a picture and a short post on their post calendar.
9. **Get reviews** (a separate page): asking customers for reviews by email, link and QR.

Reviews reach them only through the Google Business Profile API.

## Not visible in their code

The exact AI instructions, how often the server reads Google, and how they decide that a review was deleted.

## Google's side (documentation)

- `accounts.locations.reviews`: `list` (50 a page, sorted by last change), `get`, `updateReply`. A reply holds up to 4,096
  **bytes** and has a state: PENDING, APPROVED or REJECTED with a `policyViolation`.
- `accounts.locations.localPosts.create`: up to 1,500 characters, a picture by public `sourceUrl`, a LEARN_MORE button.
- Access has to be approved by Google first (see `google-business-profile.md`).

## What PitchGix built

Pages: `/gmb/reviews` (every business) and `/gmb/reviews/[clientId]` (one business). Code: `src/lib/gmb/reviews/`.

| Part | How it works here |
| --- | --- |
| Where reviews come from | A connected profile: read every 20 minutes, completely once a day. Otherwise the PitchGix extension reads the newest 30 from Google Maps in the user's browser, each time they press Read |
| Replying | Connected: posted on Google. Otherwise: copy, paste on Google, "Mark as replied" |
| Autopilot | Only reviews that came in after it was switched on. A reply goes out on its own only when there is no risk flag (money, injury, legal, ...) and no rule is broken. At most 40 a day per business. Google is asked first whether somebody answered already |
| Without a connected profile | The autopilot writes and keeps the replies; nothing is posted or emailed |
| Approval email | From the owner's own mailbox to the owner. The link opens a page; only the button there posts |
| Edited | Google: any changed word or star. Extension: a text cut short on Maps does not count as a change |
| Deleted | Only after a complete read (as many reviews as Google says there are), so a short answer never looks like deletions |
| Posts | `gmb_posts`. At the planned time: posted when connected, else the user is reminded and puts it up by hand |
| Who sees what | Reviews belong to the business, so to the user who added it. Admins see everyone's, with "Added by" and Activity |

## Left for later, as agreed

- **Get reviews** is built: see [get-reviews-study.md](get-reviews-study.md).
- **The posts calendar** is built on the same `gmb_posts` table: see [posts-study.md](posts-study.md).
