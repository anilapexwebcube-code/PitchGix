# Rank Assistant: what was studied and what PitchGix builds

Studied on 2 January 2027.

## How the study was done

| Marked | Source |
| --- | --- |
| **Seen** | The assistant itself, in the user's signed-in Rank Networks account: the launcher, the Ask and History tabs, its suggestions, and the answer to one request. |
| **Help** | Their own guides in the app: Rank Assistant, Rank Agent, Tasks and the AI connector. |
| **Code** | The public JavaScript the page loads in the browser: which addresses it calls and what it does with the answers. |

**What could not be seen.** The account has no package, and a plan needs one: "Plan it" answered with "This needs a package". So a real plan, a run, a filled History and the chat about one listing are described from Help and Code, not from use. Nothing was bought and the limit was not worked around. What happens on their server, including which AI model they use, cannot be known from outside.

## How Rank Assistant works

One sentence becomes a plan. The plan waits for a yes. The work then runs through their normal tools, and drafts wait there for a person.

1. The user types a request in their own words, or picks an example. *(Seen)*
2. The server answers with a plan: the business, a note, a direct answer when it was a question, numbered steps with the cost of each, and questions that are still open. *(Code, Help)*
3. Open questions are answered in a box and the plan is made again. Until then "Go" stays off. *(Code)*
4. "Go" runs every step in one request. The page waits ("Writing drafts can take a minute or two") and then shows a result with a link for each step. *(Code)*
5. The run is kept in History as Planned, Done or Failed. *(Code; the empty History was seen)*

### Features

| Feature | What it does | Source |
| --- | --- | --- |
| Launcher | A floating "Rank assistant" button at the bottom right of every page; "Hide for today". | Seen |
| Small pop-up | Now and then a bubble with one suggestion; "Not now" quiets it for 30 minutes. | Seen, Code |
| Ask | A box for up to 2,000 characters, Ctrl+Enter, five example requests. | Seen |
| Things you could do now | Up to five suggestions from the account's own state, each with a link; some can be handed to the assistant. Finished ones disappear. | Seen, Help |
| Work it can plan | Profile audit, grid scan, drafts for unanswered reviews, a month of posts, a campaign draft, the "monthly routine". | Seen (examples), Help |
| Questions | Answers from the account's own numbers, such as calls in the last 30 days. | Help, Code |
| This listing | A chat on a business page. It proposes changes to the description, categories, services, hours, posts, attributes and review replies as cards with before and after. Each one is applied only after a confirmation and can be undone. A monthly number of questions per business. | Help, Code |
| History | Every request with its steps and results. | Seen (empty), Code |

### How people use it

It works as a helper over the tools, not a tool of its own: it opens over the page, the request is free text, and the results live in the existing screens. The strong points are that the cost is shown before anything starts and that nothing goes public without a person. The weak points are that the floating button covers page content, the bubble interrupts, an open question is answered in free text, and the page shows no progress while a plan runs.

### Behind the screen

| Part | What was seen |
| --- | --- |
| Page | A React app built with Vite. |
| Calls | `suggestions`, `plan`, `run`, `history` and `listing/:id` (`ask`, `preview`, `apply`) under `/api/assistant`. |
| Sign-in | A bearer token with every call. Answer 402 opens the packages window. |
| Plan to run | The browser sends the whole plan back to the server when the user presses Go. Whether the server checks it again cannot be seen. |
| Connected to | Their audits, grid scans, reviews, posts, campaigns, Google Business Profile and credits. |

### Input, results and recommendations

- **Input**: free text becomes steps. Missing details come back as questions instead of guesses. The business page sets the business.
- **Results**: one line and a link per step. A step can fail while others succeed.
- **Recommendations**: worked out from the account's state (unanswered reviews, old scans), so they are not AI ideas.

## The design for PitchGix

The idea kept is "say it, see the plan and its cost, then say yes". The rest follows PitchGix's own tools and rules.

### What is different, and why

| Rank Assistant | PitchGix assistant | Why |
| --- | --- | --- |
| Floating button, pop-up bubble | A round button at the bottom right that opens a chat window (the whole screen on a phone). It never opens by itself. | It moves up above a bar at the bottom of a page, and hides while Compose is open. |
| The browser sends the plan back | The plan stays on the server. "Start" sends only its number, and the server checks access, costs and credits again. | A plan cannot be changed on the way, and cannot run twice. |
| One request, one plan | A conversation. A later message can change the plan, answer a question, start it ("yes") or ask for something new, with the same business. | People correct themselves as they go. |
| One long request | One step at a time, with progress. It can be stopped, continued later, and a failed step tried again. Scans, crawls and audits are followed to their result. | No time-outs, and the user sees what happens. |
| Open questions in free text | A search for the business, or a box for keywords, a web address or a review | Quicker, and nothing to misread. |
| Works on businesses that were set up first | Any business on Google can be named. Nothing has to be added first. | It can be tried at once. |
| The plan is all or nothing | Each step can be switched off, and keywords and grid size changed before the start | The user keeps control of the cost. |
| Needs a package | Uses the tools the user's team has, and the normal credits. Planning is free. | PitchGix gives access by team. |
| AI answers questions | The numbers come from the database. AI works out what was asked, and answers general questions in words. Without AI those come from the help guides. | A number cannot be invented. |
| Needs AI | Works without an AI key for clear requests: fixed rules read them | Only the writing steps need AI. |

### What it can do

| Step | Tool needed | Cost | Result |
| --- | --- | --- | --- |
| Map scan | Map rank grid scan | 1 grid credit per point and keyword | The average rank and the top 3 for each search. Without a size in the request it repeats the last scan's grid, so the two can be compared. |
| Deep audit | Deep GBP audit | The same grid credits, and 1 audit credit when audits are charged | The finished deep audit. Asked together with a map scan, one step does both. |
| Website crawl | Site audit | Nothing | Pages read, website health and the kinds of problems |
| Reply drafts | Reviews | Nothing | Up to 30 drafts in the approval list. None is posted. |
| Post drafts | Posts calendar | Nothing | Drafts for 1 to 4 weeks on the plan's open days. None goes out without approval, also when the plan is set to post by itself. |
| Link campaign draft | Link Building | Nothing now. The plan says what the links will cost. | A draft in the campaign wizard |
| Repeated map scan | Map rank grid scan | Nothing now. The plan says what each run uses. | A saved schedule |
| Suspension check | Suspension risk check | Nothing | The risk, and what to do about each finding |
| Review link | Review link generator | Nothing | A link to copy |
| Reply to one pasted review | Review reply generator | Nothing | A text to copy |
| Meta tags for a page | Meta tag generator | Nothing | Three options to copy |
| One email | Sales Engagement | Nothing | A subject and text to copy. It is not sent. |
| Questions | The tool the number comes from | Nothing | Calls, views, website clicks, directions, map rank, reviews, audit score, website health, credits, emails, link campaigns, what to do next |
| Anything else | The tool the page belongs to | Nothing | A link to the page where it is done |

"The monthly routine" is a map scan, a website crawl, reply drafts and four weeks of posts.

### Businesses that are not saved

A name that is not in the user's list is looked up on Google Maps, by name and city or by a Maps link. One clear match is used, several are shown to pick from. What was found is kept in the plan, and the browser can only pick from that.

| Step | Without a saved business |
| --- | --- |
| Map scan, schedule, suspension check, review link | Runs from the Google listing. Nothing is saved as a business. |
| Crawl, meta tags | Uses the web address in the request |
| Link campaign | The draft is filled from the listing, or left open for the wizard |
| One reply, email | Needs no business |
| Deep audit, posts | Their results are kept with a business, so it is added by itself at the start. The plan says so first. |

Without keywords a scan takes the business's category and city, and the plan says that too.

### Rules it keeps

- Of the saved businesses it uses only the signed-in user's own, also for an admin, because scans and credits belong to whoever starts them.
- Nothing that costs credits or creates something starts before "Start" or a "yes". Free, quick work with nothing left to ask (a reply, an email, meta tags, a review link, a suspension check) is done at once. If a cost went up or access changed since the plan was shown, the new plan is shown first.
- An open plan older than 15 minutes is worked out again when its conversation is opened.
- A step that costs credits or creates something is never repeated by itself. If the connection breaks at that moment, it says so and the user decides.
- It never posts to Google, never sends a message and never submits a campaign.
- The message goes to OpenAI as data, with a short part of the conversation, without the list of businesses. The answer must fit a fixed form, and the server turns it into steps.
- Limits for each user: 60 messages an hour, and the same hourly limits for AI writing as in the tools themselves.

### Conversations

- Every message is one row. Rows with the same `chat_id` are one conversation.
- Each message is read together with what came before: first fixed words such as yes, stop and try again, then an answer to an open question, then a small change, then AI or the fixed rules.
- A plan that a later message changes is marked `replaced` and stays readable.
- "Your conversations" opens an old one with all its messages, and it can be carried on. An earlier message can be edited and sent again; it is added at the end. A conversation can be deleted; what it made stays in its tools.
- While a scan, crawl or audit runs, the open browser tab moves it along. With the tab closed, the cron and the worker go on with scans and crawls.

### How it talks

- Greetings, thanks, goodbye and "what can you do?" are answered at once, without AI, with the person's first name. The name is filled in here and is not sent to OpenAI.
- For everything else AI writes an answer and is given what to base it on: the help guides that fit (found by their words, at most three), a list of all guides, how credits work from the settings, what the team may use, and the last messages. When it needs another guide it may ask for it once.
- Guides and pages it used are shown as links. It is told to say so when the guides do not cover something. There are no guides for link building, credits and rank alerts.
- It asks for one thing at a time. The plan comes when everything that is needed is known: details, what the user gets, the cost, and what is left.
- A question in between does not lose the plan. It says what is still waiting.
- Two safeguards do not depend on AI: a sentence that says something was started, sent, changed or deleted is taken out unless it is true, and a "yes" that AI saw starts a plan with a cost only when the message has a real word for yes in it.
- Without AI, or when OpenAI refuses, it answers from the guides and from fixed advice, still runs the tools, and says plainly when it can't think something through. If a follow-up named other searches and it was not sure, it says that it kept the old ones.

### How it is built

| Part | Where |
| --- | --- |
| Table `assistant_runs`: one row per message with its conversation, plan, state and owner | `src/db/schema.ts`, `drizzle/0042_assistant.sql`, `drizzle/0043_assistant_chats.sql` |
| Shapes and rules without a database, with tests | `src/lib/assistant/types.ts`, `rules.ts`, `rules.test.ts` |
| Reading a message in its conversation, and what to offer next, with tests | `src/lib/assistant/chat.ts`, `chat.test.ts` |
| Reading the request (AI, else the rules) | `src/lib/assistant/read.ts` |
| Finding the right help guide, and answers without AI | `src/lib/assistant/guides.ts` |
| Small talk, with tests | `src/lib/assistant/talk.ts`, `talk.test.ts` |
| How credits work, from the settings | `src/lib/assistant/know.ts` |
| The pages it can point to | `src/lib/assistant/pages.ts` |
| Making the plan: business, access, cost, open questions | `src/lib/assistant/plan.ts` |
| Answers from the database | `src/lib/assistant/answers.ts` |
| Doing the steps with the tools' own code | `src/lib/assistant/steps.ts` |
| Following a scan, crawl or deep audit to its result | `src/lib/assistant/follow.ts` |
| Saving, starting, continuing, conversations | `src/lib/assistant/store.ts` |
| Suggestions | `src/lib/assistant/suggest.ts` |
| One address for the chat. It is not a Server Action, because those wait for each other and a long step would hold up the page behind the chat. | `src/app/api/assistant/route.ts` |
| The button and the chat window | `src/components/assistant.tsx` |
| Listing details to campaign fields, shared with the campaign wizard | `src/lib/link-building/listing-fields.ts` |
| End-to-end check on its own local database: `npm run e2e:assistant` | `scripts/e2e-assistant.ts` |

## Left out

| Their feature | Why |
| --- | --- |
| Changing the listing (description, categories, services, hours, attributes) | PitchGix does not change these on Google today. It needs that feature first, with before and after and undo. |
| A profile audit without the form | The PitchGix audit needs facts a person reads from the profile. The assistant offers the deep audit, or links to the form. |
| Rank Agent (work on its own schedule) | PitchGix already has scan schedules, the post plan and the review autopilot for this. |
