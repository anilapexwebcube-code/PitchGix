# The Pricing page

`/pricing` is a public page: visitors, search engines and signed-in users all see it.
The code is in `src/app/(public)/pricing/`.

## Where the numbers come from

Nothing is written into the page. It reads the settings an admin changes under **Credits → Users and prices**
(`/credits/manage`):

- **Packages:** names, monthly and yearly prices, and the credits of each.
- **Single credits:** the amounts and prices for link building, grid and audit credits.
- **Currency, free grid credits a month,** and how many credits a published link takes.

So every package and price saved there is public. "2 months free" shows only when it is exactly true for every package.
Audit credits are not sold on the page while audits do not use credits.

## What the buttons do

| Who looks | What happens |
|---|---|
| A visitor | Signs in, then comes back with the package or credits they picked marked. Nothing is ordered by itself. |
| A user with a tool that uses credits | Goes to Stripe's page, or upgrades, switches or keeps the package. |
| The same user, for credits none of their tools use | Can buy them too. The page says that they stay on the balance until an admin turns on a tool for them. |
| The same user, Stripe not connected | An admin gets a link to connect it. A member can ask an admin for credits. |
| A user without such a tool | The buttons are off, and the page says why. |

Buying uses the same actions as the Credits page (`src/app/(app)/credits/actions.ts`), so orders, receipts and the
activity log are the same.

## When a tool is added

Each tool in `src/lib/tools.ts` needs its line in `INCLUDED` in `page.tsx`. The type check fails without it.

## What the page must not say

PitchGix makes no money-back promise and has no limit on profiles per package. Refunds are described in the terms.
