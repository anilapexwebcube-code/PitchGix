# Posts calendar: what the Rank Networks tool does, and what PitchGix built

Studied in December 2026 from the public JavaScript of `app.ranknetworks.com` (REA: the `Calendar`, `Posts`,
`AutoPostBar`, `ApprovePublic` and `postRules` files and their API calls), and from Google's and OpenAI's own docs.
Nothing was created, posted or paid for in their app.

## Their tool

| Part | What it does |
| --- | --- |
| Calendar | One month per business; a day opens a new post at 10:00; Google's own posts show on their days; past days cannot be planned |
| Post editor | Topic, "Write it for me", text up to 1,500 characters with rules, button and link, uploaded photo or AI picture, day and time; schedule (5 minutes ahead at least), draft, publish now |
| Auto posting | How often, days, hour, up to 100 topics with a share and a link (typed, suggested, CSV), the busiest days from 90 days of Google's numbers, pictures (none, AI, own photos in turn), default button, approve first or automatic; writes the next 4 weeks; single days can be left out |
| Waiting posts | Edit, approve, delete, "Approve all" |
| Client approval | One link a month (this or the next), optional email and note, 45 days, a new link ends the old one; the client approves or sends back with a reason |
| Posts on Google | Live posts first, with type, state, photo, text, coupon, button; view and delete |

Event and offer posts are shown but cannot be made there either. Not visible from outside: their AI instructions,
limits on the server, and how a failed post is handled. Those parts are PitchGix's own.

## PitchGix

| Part | Where |
| --- | --- |
| Pages | `/gmb/posts`, `/gmb/posts/[clientId]` (`?new=1`, `?post=<id>`); public `/r/posts/<token>` and `/r/post-photo/<token>` |
| Rules (days, times, shares, topics, busiest days, wording), tested | `src/lib/gmb/posts/rules.ts`, `google.ts`, `rules.test.ts` |
| Data and photos | `src/lib/gmb/posts/store.ts`; tables `gmb_posts`, `gmb_post_plans`, `gmb_post_approvals`, `gmb_photos` (migration 0021) |
| AI words, topic ideas, pictures | `src/lib/gmb/posts/write.ts` |
| Posting, the plan, approval | `src/lib/gmb/posts/work.ts`, `approval.ts` (`calendarTick` and `pictureTick` run in the cron and the worker) |

How it behaves:

- **Posts from the Reviews inbox** live in the same table and go up through the same `postsTick`.
- **Google not connected:** at its time a post becomes "Put it up now", the user is told, and copies the words and the picture.
- **Never twice:** a post is claimed before it is sent. If PitchGix stops half way it is marked as failed for a person to check.
- **A plan's day** is unique in the database, so two runs cannot write it twice. Deleting a plan's post leaves the day out.
- **Approve first is the default.** A post nobody approved, or that the client sent back, does not go out.
- **Editing an approved post** takes the client's approval mark off it.
- **AI pictures** are off by default: `gpt-image-2.5-flare`, medium, about 1 US cent each, at most 30 a month per user. The page says that a real photo is better and that an AI picture must not pass for one.
- **Photos** are stored as JPEG in the database, at most 60 of its own per business. Google's limits (250 px, 10 KB) are checked first.
- **Privacy:** members see their own businesses, admins see all with "Added by". Photo and approval addresses hold a long random part.

## Event and offer posts

Their tool only shows them. PitchGix makes them (`gmb_posts.happening`, null for an update). From Google's LocalPost
reference: an event and an offer both need a title and all four of start day, start time, end day and end time; the
code, link and terms belong to an offer; the button of an offer is ignored, so the editor hides it. Our own limits, not
Google's: a title of 58 characters and a year at most. Hotels are stopped from posting offers.

## The calendar's look

Studied on reactbits.dev (Advent Calendar): a tray of rounded tiles with small gaps, a wide tile that counts down, the
number top left, a status chip top right, the title at the bottom, and doors that open. Its code is not in the React Bits
registry, so `calendar.tsx` is our own. Unlike theirs, days keep their weekday column, because this one is used to plan.
The rolling digits are React Bits' Counter.
