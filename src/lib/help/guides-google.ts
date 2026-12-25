// Help guides: businesses, Google accounts, reviews, posts and the quick Google tools.
import type { Guide } from "./types";

const guides: Guide[] = [
  {
    slug: "add-a-business",
    title: "Add a business and read its page",
    summary: "Put a client's Google listing on your list once. Its map scans, audits, reviews and posts then come together on one page.",
    icon: "building",
    open: { href: "/gmb/businesses", label: "Open All businesses" },
    access: { any: ["gmb_audit", "gmb_grid_scan", "gmb_deep_audit", "gmb_reviews", "gmb_get_reviews", "gmb_posts"] },
    need: [
      "At least one of the business tools, switched on for you by an admin. The **Add a business** button on this page needs the Business Profile audit.",
      "The business name and city, or its Google Maps link.",
      "For a number under **Map rank by keyword**: a map scan of the business.",
    ],
    steps: [
      {
        title: "Open the list",
        text: "In the menu, open **GMB Tools**, then **All businesses**. You see the businesses you added. Admins see everyone's and can filter by person.",
        shot: { name: "add-a-business-list", alt: "The Businesses page with a card for each business", caption: "Each card shows the map score, average rank and audit score of one business." },
      },
      {
        title: "Add the business",
        text: "Press **Add a business**. Under **Find the business on Google**, type at least three letters of the name and city, then pick the listing. The fields below fill in from Google.",
        shot: { name: "add-a-business-form", alt: "The form for adding a client, with the Google search on top", caption: "Pick the listing from the suggestions and the details fill in for you." },
      },
      {
        title: "Check the details and save",
        text: "Only **Business name** is required. Add up to three searches the client wants to be found for under **Search terms (up to 3)**, and anything your team should know under **Notes for the team**. Press **Add client**, and its audit page opens.",
      },
      {
        title: "Or add it from another tool",
        text: "In **Reviews**, **Get reviews** and **Posts calendar**, use **Add a business: type its name** and pick it from Google's suggestions. A business you ran a map scan for shows under **Found in your scans**, where one press on **Add** puts it on the list. Ticking a profile in **Business accounts** adds it too.",
      },
      {
        title: "Open the business page",
        text: "Go back to **All businesses** and open a card. The page brings together **Map scans**, **Profile audits** and **Scheduled scans**, and buttons at the top start a **New map scan** or an audit. Use **Edit details** when something about the business changes.",
        shot: { name: "add-a-business-page", alt: "The page of one business with its visibility score and map ranks", caption: "One page for everything you know about the business." },
      },
      {
        title: "Read the visibility score",
        text: "**Visibility score** is out of 100, in two halves. **Map half** comes from map scans: how often the business is in the top 3. **Customer actions half** needs a connected Google profile and compares calls, direction requests and website clicks with views over the last 28 days.",
      },
      {
        title: "Take a business off the list",
        text: "If the business has no audits, use **Remove from businesses** on its page. Its map scans and schedules stay, but the reviews, posts and customers saved for it in PitchGix are deleted, and nothing changes on Google. With audits, press **Delete client** on its audit page instead, which deletes those audits as well.",
      },
    ],
    tips: [
      "Always pick the listing from Google's suggestions. Scans are matched to a business by its Google ID, and a name alone is easy to mix up.",
      "**Since the first scan** fills in after a second scan with the same keyword and grid, so keep those the same each time.",
      "Added the same listing twice? PitchGix opens the one you already have instead of making a copy.",
    ],
    faq: [
      { q: "Why don't I see a teammate's business?", a: "Each person sees the businesses they added. Admins see all of them." },
      { q: "Does adding a business change anything on Google?", a: "No. It only makes a record in PitchGix." },
      { q: "Why is there no Add a business button on my page?", a: "That button belongs to the Business Profile audit, which an admin switches on for you. Without it, add the business from **Reviews**, **Get reviews** or **Posts calendar**." },
      { q: "What if the business has no Google listing?", a: "Fill in the form by hand. You can add a **Google Maps link** later under **Edit details**." },
    ],
    related: ["connect-google-accounts", "business-profile-audit", "map-rank-scan"],
    keywords: ["client", "listing", "google maps", "visibility score", "gmb", "business profile", "place id"],
  },
  {
    slug: "connect-google-accounts",
    title: "Connect Google accounts",
    summary: "Link the Google account that manages a Business Profile, yours or a client's. PitchGix can then read every review, post replies and publish posts.",
    icon: "store",
    open: { href: "/gmb/businesses/google", label: "Open Business accounts" },
    access: { any: ["gmb_audit", "gmb_grid_scan", "gmb_deep_audit", "gmb_reviews", "gmb_get_reviews", "gmb_posts"] },
    need: [
      "Google's approval of PitchGix for its Business Profile API, and the Google sign-in details an admin saves in **Settings**. Until both are there, the page says so and connecting is switched off.",
      "A Google account that is an owner or manager of the profile.",
      "To email an invite from PitchGix: a connected mailbox.",
    ],
    steps: [
      {
        title: "Open Business accounts",
        text: "In the menu, open **GMB Tools**, then **Business accounts**. A yellow notice at the top means an admin still has something to set up, or Google has not approved access yet.",
      },
      {
        title: "Connect your own account",
        text: "Press **Connect a Google account** and choose the account on Google's screen. Tick the permission for Business Profiles there, or PitchGix cannot see any location. Finish within 15 minutes, or start again.",
      },
      {
        title: "Pick the profiles to work with",
        text: "Choose the account under **Google accounts**. Its locations show under **Profiles**, and **Search locations** helps with a long list. Tick the ones you look after, up to 100 at a time, because only ticked profiles are saved in PitchGix.",
        shot: { name: "connect-google-accounts-profiles", alt: "The Business accounts page with an account on the left and its locations on the right", caption: "Tick a location and it becomes one of your businesses." },
      },
      {
        title: "Check what was matched",
        text: "A ticked profile joins the business you already have when both point to the same Google listing. Otherwise a new business is made. Untick it to take it out again: the business, its scans and its audits stay.",
      },
      {
        title: "Invite a client",
        text: "Under **Invite a client to connect**, copy **Your connect link** and send it yourself. Or use **Or email it to the client**, add a short note, choose **Send from** and press **Send the invite**. The link works for 30 days, and you can email up to 20 invites a day.",
        shot: { name: "connect-google-accounts-invite", alt: "The invite card with the connect link and the email form", caption: "Send the link yourself, or let PitchGix email it from your mailbox." },
      },
      {
        title: "What the client does",
        text: "The client opens the link, presses **Connect with Google** and agrees on Google's screen. They need no PitchGix account, and you never see their password. You get a notification, the account shows in your list with the badge **Client**, and you tick its profiles.",
        shot: { name: "connect-google-accounts-client", alt: "The page a client sees after opening the connect link", caption: "Your client only has to press one button and sign in to Google." },
      },
      {
        title: "Reconnect or disconnect",
        text: "If Google ends the connection, the account asks to be reconnected: press **Reconnect Google** and sign in again. **Disconnect** makes Google forget the permission. Your businesses stay in PitchGix, but replies and posts are then done by hand.",
      },
    ],
    tips: [
      "Think a link went to the wrong person? **Make a new link** stops the old one straight away, also in invites you already emailed.",
      "A location without a tick is not saved, so a client with many branches can share only the ones you work on.",
      "A connected business also shows **Profile views**, **Calls**, **Website clicks** and **Direction requests** on its page. Google adds the newest days a little late.",
    ],
    faq: [
      { q: "Is the connect button grey?", a: "Google has not approved Business Profile access for your PitchGix yet, or an admin has not saved the Google sign-in details. You can still read reviews with the browser extension and do posts by hand." },
      { q: "Can my teammates see the account I connected?", a: "Members see only their own connections. Admins see all of them, with the name of who connected each one." },
      { q: "Does ticking a profile change anything on Google?", a: "No. Something only changes on Google when a reply or a post goes up, from a person pressing the button or from an autopilot or plan you switched on." },
    ],
    related: ["add-a-business", "review-inbox", "posts-calendar"],
    keywords: ["google sign-in", "business profile api", "invite client", "connect link", "locations", "permission", "oauth"],
  },
  {
    slug: "review-inbox",
    title: "Read and answer Google reviews",
    summary: "See the reviews of all your businesses in one place, answer them with AI or a template, and turn a good one into a post.",
    icon: "reviews",
    open: { href: "/gmb/reviews", label: "Open Reviews" },
    access: { tool: "gmb_reviews" },
    need: [
      "The Reviews tool, switched on for you by an admin.",
      "A connected Google profile to read every review and post replies from here, or the PitchGix browser extension to read the newest 30.",
      "For AI replies: an OpenAI key an admin saved in **Settings**.",
    ],
    steps: [
      {
        title: "Bring the reviews in",
        text: "Add the business with **Add a business: type its name**, then press **Read reviews** on its card. A connected business is also read on its own, about every 20 minutes. Without a connection, the extension reads the newest 30 from Google Maps in your browser, each time you ask.",
      },
      {
        title: "Find the ones that need you",
        text: "Search by word or name, choose a business and a rating, and pick **Needs reply** in the list of what to show. Press **Apply**. You can also look only at reviews that were **Edited** or **Deleted**, because PitchGix keeps its own copy.",
        shot: { name: "review-inbox-list", alt: "The Reviews page with filters and a list of reviews from several businesses", caption: "Filter to Needs reply and work down the list." },
      },
      {
        title: "Write a reply",
        text: "Press **Reply** on a review. Type your own answer, press **Write it for me**, or choose a saved text under **Use a template…**. PitchGix warns you about things like phone numbers, links or legal talk, and blocks a reply with an unfilled blank or an offer in return for a changed review.",
        shot: { name: "review-inbox-reply", alt: "A review with a written reply open under it", caption: "Read the draft, change what you like, then send it." },
      },
      {
        title: "Put it on Google",
        text: "For a connected business, press **Post on Google** and confirm. Google checks each reply first, so it can say **Being checked** for a while. Without a connection, follow the three buttons: **1. Copy the reply**, **2. Paste it on Google**, **3. Mark as replied**.",
      },
      {
        title: "Answer several at once",
        text: "On the page of one business, tick up to 20 reviews and choose to reply to them together. Pick **Write each one from its review (AI)** or a template, then press **Write the replies**. Read them, untick any you don't want, and post them or keep them under **Waiting for you**.",
      },
      {
        title: "Save your standard replies",
        text: "Under **Reply templates** on the business page, press **New**. Give it a name, choose the ratings it is for and write the text. Fill-ins such as **First name** and **Business name** are replaced for each review, and a part in [square brackets] is left out when its fill-in is empty.",
      },
      {
        title: "Turn a good review into a post",
        text: "On a 4 or 5 star review with a few written words, press **Turn into a post**. Check the picture and **Words of the post**, choose a day and time, and press **Schedule the post**. It goes up on its own for a connected business; otherwise you get a reminder and put it up by hand.",
        shot: { name: "review-inbox-post", alt: "The window that makes a post from a review, with the picture on the left", caption: "The quote on the picture stays in the customer's own words." },
      },
    ],
    tips: [
      "**Download CSV** on a business page saves the reviews you have filtered, ready for a client's spreadsheet.",
      "Marked one as answered by mistake? Press **Not replied yet** to put it back.",
      "Each business can have up to 50 templates, so make one per rating and one per common topic.",
    ],
    faq: [
      { q: "Why do I only see 30 reviews?", a: "The business is not connected to Google, so the extension reads only the newest 30 each time. Older ones that were saved before stay. Connect the profile to read them all." },
      { q: "Can I change a reply that is already on Google?", a: "Yes. Press **Edit reply**, change it and post it again. For a business that is not connected, change it on Google." },
      { q: "What happens when a customer deletes a review?", a: "PitchGix keeps its copy and marks it **Deleted**. This is only certain for a connected profile, where every review is read." },
    ],
    related: ["review-autopilot", "ask-for-reviews", "connect-google-accounts"],
    keywords: ["reviews", "reply", "answer", "stars", "template", "csv", "google", "respond"],
  },
  {
    slug: "review-autopilot",
    title: "Let the autopilot answer reviews",
    summary: "The autopilot writes a reply to each new review of a business. You decide which ones go out on their own and which ones wait for you.",
    icon: "refresh",
    open: { href: "/gmb/reviews", label: "Open Reviews" },
    access: { tool: "gmb_reviews" },
    need: [
      "An OpenAI key an admin saved in **Settings**. Without it the autopilot cannot be switched on.",
      "A connected Google profile if replies should go out on their own. Without one, every reply waits for you to copy it.",
      "A connected mailbox, if you want the waiting replies by email.",
    ],
    steps: [
      {
        title: "Open the business",
        text: "Go to **Reviews** and press **Open** on the business. The **Autopilot** card shows whether it is on. Each business has its own settings.",
      },
      {
        title: "Choose which ratings it may answer",
        text: "Press **Set it up**. Under **Reply on its own from**, choose the lowest rating it may answer alone, from **5 stars only** to **Every rating**. It starts at 4 stars and up.",
        shot: { name: "review-autopilot-settings", alt: "The Autopilot card with its settings open", caption: "Pick the ratings, the tone and the language for this business." },
      },
      {
        title: "Set the voice",
        text: "Choose a tone: **Friendly**, **Professional**, **Formal** or **In my own words**, where you describe it yourself. For the language, pick **Same as the review** or **Always English**.",
      },
      {
        title: "Decide what waits for you",
        text: "Keep **Keep lower ratings for my OK** ticked, and replies to low reviews wait for a person. If you untick it, those replies are posted too. Reviews about things like money, injuries or legal threats always wait, whatever you choose.",
      },
      {
        title: "Get the waiting ones by email",
        text: "Tick **Email me the replies that wait** and choose **One email per review** or **Once a day, about 8 am**. The email goes to the person who added the business and has replies to choose from. Its button opens a page where the reply can be changed and posted, and the link works for 7 days.",
      },
      {
        title: "Switch it on",
        text: "Press **Switch the autopilot on**. It answers only reviews that come in from now on, within about half an hour of reading them, and at most 40 a day for one business. If someone already answered on Google, it leaves that review alone.",
      },
      {
        title: "Work through the queue",
        text: "Replies that need you are on the business page under **Waiting for you**. Read one, then press **Post on Google**, ask for another with **Write again**, or press **Discard**. A discarded reply is gone, but the review stays under **Needs reply**.",
        shot: { name: "review-autopilot-queue", alt: "The Waiting for you card with written replies and their buttons", caption: "Nothing in this queue goes out until you say so." },
      },
    ],
    tips: [
      "Start with **5 stars only** for a week, read what it writes, then lower the rating.",
      "Use **In my own words** to describe how the owner really talks, for example short and a little cheeky.",
      "Changed your mind? **Switch off** stops new replies. The ones already waiting stay in the queue.",
    ],
    faq: [
      { q: "Will it answer the old reviews?", a: "No. It only looks at reviews that arrive after you switch it on. For older ones, reply to several at once on the business page." },
      { q: "Why is a 5 star reply waiting for me?", a: "The review touched a risky subject, the reply had something in it that you should check, or Google did not accept it. The reason is shown with the reply." },
      { q: "What does it do when the profile is not connected?", a: "Each time you read the reviews, it writes a reply for the new ones and keeps them for you. You copy each one and paste it on Google." },
    ],
    related: ["review-inbox", "connect-google-accounts", "workspace-settings"],
    keywords: ["automatic replies", "auto reply", "approval", "ai", "tone", "risky review", "queue"],
  },
  {
    slug: "ask-for-reviews",
    title: "Ask customers for a Google review",
    summary: "Ask by email, WhatsApp, text or QR code, one at a time or on its own after each job. Then see who likely left a review.",
    icon: "megaphone",
    open: { href: "/gmb/get-reviews", label: "Open Get reviews" },
    access: { tool: "gmb_get_reviews" },
    need: [
      "The Get reviews tool, switched on for you by an admin.",
      "A business matched to its Google listing, so there is a review link to send.",
      "A connected mailbox for the emails. WhatsApp and text messages go out from your own phone or computer.",
    ],
    steps: [
      {
        title: "Choose the business",
        text: "Open **Get reviews**. Press **Start asking** or **Open** on a business, or bring in a new one with **Add a business: type its name**.",
      },
      {
        title: "Ask one customer now",
        text: "On the **Ask a customer now** card, choose **Email**, **WhatsApp** or **Text message**. For an email, fill in the name and address, add **A personal line (optional)** and press **Send the request**. For the other two, PitchGix opens the message with the words ready, and you send it yourself.",
        shot: { name: "ask-for-reviews-ask", alt: "The card for asking one customer, with tabs for email, WhatsApp and text", caption: "Everyone gets the same words and the same link, as Google asks." },
      },
      {
        title: "Put your customers on the list",
        text: "On the **Customers** card, press **Add one**, or **Import a file** with a CSV or Excel file of up to 5,000 customers. **Zapier and other tools** gives you an address other software can send customers to. If a job is still running, tick **The job is not done yet** and press **Job done** later.",
      },
      {
        title: "Let it ask on its own",
        text: "On the **Automation** card, open the settings. Choose the mailbox, how long after the job the **First email** goes out, the **Time zone of the business** and whether to send **One reminder**. Save, then press **Switch on**.",
        shot: { name: "ask-for-reviews-automation", alt: "The settings window of the automation", caption: "Set the timing once, and each customer is asked after their job." },
      },
      {
        title: "Share the link or the QR code",
        text: "**Links to share** has two links. **Google review link** opens Google's review box, and **Request page** first asks how it went. Pick which one the QR code opens and press **Download PNG** to print it.",
      },
      {
        title: "Read the private notes",
        text: "On the request page every customer gets the same Google button, whatever face they pick. Someone who picks one of the three lower faces can also leave a private note for the business. You get a notification, and you read the notes on the business page.",
      },
      {
        title: "See what came back",
        text: "**Who was asked** lists each request and its result. **Likely reviewed** means a new Google review with the same first name and last initial came in within 30 days. PitchGix looks for these when the reviews are read, so keep them fresh under **Reviews**.",
        shot: { name: "ask-for-reviews-results", alt: "The list of who was asked, with the result for each customer", caption: "The list shows who was asked, how, and who likely left a review." },
      },
    ],
    tips: [
      "Ask soon after the job, while the customer still remembers the details.",
      "Leave rewards out. PitchGix refuses a personal line that offers something for a review, or that asks only for good ones, because Google does not allow it.",
      "Use **See the email** in the automation settings to read exactly what a customer will get.",
    ],
    faq: [
      { q: "How often can one customer be asked?", a: "Once a month, with one reminder at most. People on the do-not-contact list are never emailed." },
      { q: "How many emails go out in a day?", a: "Up to 50 for each business to start with. You can set it as high as 200 under **Emails a day, at most**. The mailbox's own daily limit counts too, and it is shared with your campaigns." },
      { q: "When do the automatic emails arrive?", a: "First emails go out at 10 am in the business's time zone. Automatic emails are never sent outside 10 am to 8 pm there. A request you send by hand goes out when you press the button." },
      { q: "Why does it say likely, and not certain?", a: "Google does not say which customer wrote a review. PitchGix compares the name and the date, so read it as a good guess." },
    ],
    related: ["review-inbox", "connect-a-mailbox", "review-link-qr"],
    keywords: ["review request", "whatsapp", "sms", "reminder", "qr code", "zapier", "feedback", "more reviews"],
  },
  {
    slug: "posts-calendar",
    title: "Plan Google posts on a calendar",
    summary: "Write updates, events and offers for a Business Profile, or let AI plan the next four weeks. Your client can approve them on a private page.",
    icon: "calendar",
    open: { href: "/gmb/posts", label: "Open Posts calendar" },
    access: { tool: "gmb_posts" },
    need: [
      "The Posts calendar, switched on for you by an admin.",
      "A connected Google profile if posts should go up on their own. Without one, PitchGix reminds you and you put them up by hand.",
      "For AI words, pictures and the plan: an OpenAI key an admin saved in **Settings**.",
    ],
    steps: [
      {
        title: "Open a calendar",
        text: "Open **Posts calendar** and press **Plan its posts** or **Open the calendar** on a business. Each post on the month has a colour: **On Google**, **Planned**, **Waiting for approval**, **Draft** or **Needs you**. Check the time zone at the top, since all days and times use it.",
        shot: { name: "posts-calendar-month", alt: "The month calendar of one business with posts on several days", caption: "The whole month at a glance, with a colour for each post's state." },
      },
      {
        title: "Write a post",
        text: "Press a day, or **New post**. Choose **Update**, **Event** or **Offer**, and type the words yourself, or fill in **What is it about?** and press **Write it for me**. A post can have up to 1,500 characters, and an update or event can have a button such as **Learn more** or **Call now**.",
        shot: { name: "posts-calendar-editor", alt: "The post editor with the words on one side and a Google preview on the other", caption: "The preview shows how the post will look on Google." },
      },
      {
        title: "Add a picture and a time",
        text: "Use **Upload a photo**, or **Make one with AI**, which each person can do 30 times a month. Choose the day and time, then press **Put it on the calendar**. **Save draft** keeps it for later, and **Publish now** puts it up at once for a connected business.",
      },
      {
        title: "Let AI plan four weeks",
        text: "On the **Auto posting** card, press **Set it up**. Choose how often, the topics, the pictures, and whether you approve each post first. Press **Save and switch on**, and the posts of the next 4 weeks are written one after the other.",
        shot: { name: "posts-calendar-plan", alt: "The Auto posting window with how often, topics and pictures", caption: "Choose the days and topics once, and the plan writes ahead." },
      },
      {
        title: "Approve what the plan wrote",
        text: "Posts that wait for you are at the top of the page. Press **Approve** or **Edit** on each one, or **Approve all**. A post that nobody approved does not go out.",
      },
      {
        title: "Ask the client to approve",
        text: "Under **Client approval**, press **Send a month to the client**, choose the month and email or copy the link. The client needs no account: they press **Approve**, or **Send back** and say what should change. The link works for 45 days, and a post they send back becomes a draft.",
      },
      {
        title: "Put it up by hand if you must",
        text: "When a business is not connected, PitchGix tells you when a post is due. Use **Copy the text** and **Picture**, add the post on Google, then press **I posted it**.",
      },
    ],
    tips: [
      "Real photos do better than AI pictures. Add up to 60 of the business's own, and the plan uses each one in turn.",
      "Give a topic a link and its posts get a button to that page. AI also reads the page before it writes.",
      "Don't want a post on one day of the plan? Press **Leave out** next to it under **Coming days**.",
    ],
    faq: [
      { q: "What happens to planned posts when I switch auto posting off?", a: "Nothing new is written. Posts already on the calendar stay, and the planned ones still go out." },
      { q: "Can I delete a post that is already on Google?", a: "Yes, for a connected business. Find it under **Posts on Google** and press **Delete**. It cannot be brought back." },
      { q: "How soon can a post go out?", a: "At least five minutes from now, and at most a year ahead. For right now, use **Publish now**." },
    ],
    related: ["connect-google-accounts", "review-inbox", "add-a-business"],
    keywords: ["google posts", "schedule", "offer", "event", "auto posting", "client approval", "content plan"],
  },
  {
    slug: "ai-review-replies",
    title: "Write one review reply with AI",
    summary: "Pick a Google review or paste one, and get a reply you can edit. It also tells you what went wrong and which reviews need extra care.",
    icon: "star",
    open: { href: "/gmb/review-replies", label: "Open AI review replies" },
    access: { tool: "gmb_review_reply" },
    need: [
      "The review: the business name to find it on Google, or its text to paste.",
      "An OpenAI key an admin saved in **Settings**. Without it the page says the AI writer is not switched on.",
      "Any phone number or email address the reply may mention.",
    ],
    steps: [
      {
        title: "Choose a review",
        text: "Under **Find on Google**, type the business name, pick it from the list and choose a review. Google shares up to five reviews per business. The browser extension reads the newest 30 and marks the ones already answered.",
      },
      {
        title: "Or paste one",
        text: "Open **Paste a review**, paste the text and choose the stars. The reviewer's name is optional. A rating without any words works too.",
        shot: { name: "ai-review-replies-paste", alt: "The Paste a review tab with a review, four stars and a name filled in", caption: "Paste a review from anywhere and choose its stars." },
      },
      {
        title: "Pick a tone",
        text: "Choose **Professional**, **Friendly**, **Apologetic**, **Grateful** or **Short**. A line under the buttons explains the one you picked.",
      },
      {
        title: "Tell it about the business",
        text: "Open **Business details** and add the name, the type of business and a sign-off. Put contact details in **Details the reply may use (optional)**, because the AI is told never to make any up.",
        shot: { name: "ai-review-replies-details", alt: "The Write the reply step with a tone chosen and the business details filled in", caption: "The reply uses only the business details you give it here." },
      },
      {
        title: "Write and check the reply",
        text: "Press **Write the reply**. Below the draft, **What the review says** lists what went wrong and what they liked. If you see **Handle with care**, let a manager read the review before anyone answers.",
      },
      {
        title: "Finish it and use it",
        text: "Press **Edit** to change the words, or **Regenerate** for a different version. Then press **Copy reply** and paste it under the review on Google. In the app, a review from **Your profiles** can go straight up with **Post on Google**, after you confirm.",
      },
    ],
    tips: [
      "Read the warnings under the draft. They point out things like a promised refund, a leftover blank or a customer's full name.",
      "Not signed in? The same tool is free on the public website, and there you copy the reply and post it yourself.",
      "Looking after many reviews? The Reviews tool keeps them all in one place and can answer several at once.",
    ],
    faq: [
      { q: "Is there a limit?", a: "Teammates with the tool can write 120 replies every 15 minutes. The free public page allows 10 replies every 15 minutes from one network, and it also has a daily limit for all visitors together." },
      { q: "Is the review or the reply saved?", a: "No. For signed-in teammates, admins can see who used the tool, when, for which business and the star rating, but not the review or the reply." },
      { q: "Which language is the reply in?", a: "The language of the review. When a review has only stars, the reply is in English." },
    ],
    related: ["review-inbox", "review-autopilot", "free-tools"],
    keywords: ["ai reply", "respond to review", "bad review", "review response generator", "openai", "tone"],
  },
  {
    slug: "review-link-qr",
    title: "Make a review link and QR code",
    summary: "Get the link that opens Google's review box for a business, and a QR code in your own colours to print.",
    icon: "qr",
    open: { href: "/gmb/review-link", label: "Open Review link and QR code" },
    access: { tool: "gmb_review_link" },
    need: [
      "The business name and city, its Google Maps link, or its Place ID.",
      "A logo of up to 2 MB, if you want one in the QR code.",
    ],
    steps: [
      {
        title: "Find the business",
        text: "Type the name and pick it from the suggestions, or paste a Google Maps link, a review link or a Place ID. Then press **Generate review link**. A business you pick from the suggestions gets its link straight away.",
        shot: { name: "review-link-qr-find", alt: "The form with a Google Maps link pasted in", caption: "A name, a Maps link or a Place ID all work." },
      },
      {
        title: "Confirm it is the right one",
        text: "After a pasted link or ID, check the name and address and press **Yes, create the link**. If it is a different business, press **No, search again**.",
      },
      {
        title: "Copy and test the link",
        text: "Press **Copy Link** to share it in a message or an email. **Link check** tells you whether the link leads to Google's review form. Also press **Test Link** once while you are signed in to Google, because Google shows the form only to people who are signed in.",
      },
      {
        title: "Style the QR code",
        text: "Under **Customise the QR code**, set **Code colour** and **Background colour**, and press **Add logo** if you like. Keep the code darker than the background. When phones could not read the colours, you get a warning and the downloads are switched off.",
        shot: { name: "review-link-qr-design", alt: "A finished review link with its QR code and the colour settings", caption: "Changes show in the QR code, every download and the review card." },
      },
      {
        title: "Download it",
        text: "Next to the QR code, save it as a PNG, SVG or PDF file. PNG suits a website or a message, while SVG and PDF stay sharp at any size in print.",
      },
      {
        title: "Print a review card",
        text: "Under **Make a review card**, add a business name and a short message, choose a card size and press **Print review card**. Print at 100% scale so the size comes out right.",
      },
    ],
    tips: [
      "Scan the finished code with your own phone before you print a stack of cards.",
      "Ask all your customers, not only the happy ones, and never offer a reward. Google can remove reviews that break its rules.",
      "In Get reviews, each business already has its link and a plain QR code ready.",
    ],
    faq: [
      { q: "Does the QR code expire?", a: "Not on its own. It holds the review link itself, so it works until Google changes or removes the listing." },
      { q: "Is it free without an account?", a: "Yes. The public page makes the same link and QR code, with up to 30 searches every 15 minutes from one network." },
      { q: "Why does Google ask customers to sign in?", a: "Google takes reviews only from people with a Google account. That is normal, and the link still works." },
    ],
    related: ["ask-for-reviews", "ai-review-replies", "free-tools"],
    keywords: ["review link", "qr code", "place id", "print", "review card", "logo", "short link"],
  },
  {
    slug: "meta-tags",
    title: "Write a page title and description with AI",
    summary: "Give a page address and get three title and description options for Google, plus a check of the tags the page has now.",
    icon: "tag",
    open: { href: "/gmb/meta-tags", label: "Open AI meta tag generator" },
    access: { tool: "gmb_meta_tags" },
    need: [
      "The full address of a public web page, starting with https://.",
      "An OpenAI key an admin saved in **Settings**.",
      "A search phrase the page should be found for, if you have one.",
    ],
    steps: [
      {
        title: "Enter the page",
        text: "Paste the address under **Page to improve**. The tool reads the live page, so one behind a sign-in will not work.",
        shot: { name: "meta-tags-form", alt: "The form with a page address and a keyword filled in", caption: "One address and, if you like, one keyword." },
      },
      {
        title: "Add a keyword",
        text: "Type a search phrase under **Keyword (optional)**. If you leave it empty, the tool picks one that fits the page.",
      },
      {
        title: "Write the tags",
        text: "Press **Write meta tags**. It reads the page, checks the tags it has now and writes three options.",
      },
      {
        title: "Look at the current page",
        text: "**Page score** sums up all the checks. **Search snippet checks** looks at length, keyword and content, and **Tags on the page** shows what is missing or there twice.",
      },
      {
        title: "Choose an option",
        text: "Go through the three options under **Your new meta tags** and switch the preview between desktop and mobile. It shows whether the text is likely to be cut short. Open **Compare with the current tags** to see the old ones.",
        shot: { name: "meta-tags-result", alt: "Three title and description options with a Google preview", caption: "Switch between the options and see each one as a Google result." },
      },
      {
        title: "Copy it to your website",
        text: "Press **Copy both** to paste the words into your website editor, or **Copy as HTML** for a developer. The tool never changes your website.",
      },
    ],
    tips: [
      "Keep titles to 60 characters and descriptions to 158. The bars turn red when a text is too long.",
      "Describe this one page, not the whole business, and check that every fact is true before you use it.",
      "Copy the option you like before you leave, because the results are not saved.",
    ],
    faq: [
      { q: "Will Google always show my title and description?", a: "No. Google sometimes writes its own from the page, so the preview is an estimate." },
      { q: "How many pages can I do?", a: "Teammates with the tool can do 60 pages every 15 minutes. The free public page allows 5 every 15 minutes from one network." },
      { q: "Can I use it without an account?", a: "Yes. The public page has the same tool with a lower limit." },
    ],
    related: ["site-audit", "free-tools", "ai-review-replies"],
    keywords: ["seo title", "meta description", "title tag", "search snippet", "google preview", "keyword"],
  },
  {
    slug: "free-tools",
    title: "Use the free tools without an account",
    summary: "Four small tools anyone can open: review replies, a review link with a QR code, meta tags and a suspension check. No sign-in and no card.",
    icon: "globe",
    open: { href: "/free-tools", label: "Open Free tools" },
    access: "everyone",
    need: [
      "A web browser. There is nothing to install and no account to make.",
      "What the tool works on: a business name, a Google Maps link, a review or a page address.",
    ],
    steps: [
      {
        title: "Open the page",
        text: "Go to **Free tools** in the menu of the public website. Every card says what the tool does and how often you can use it. Click anywhere on a card to open the tool.",
        shot: { name: "free-tools-page", alt: "The Free tools page with a card for each of the four tools", caption: "Four tools, each with its limit on the card." },
      },
      {
        title: "Reply to a review",
        text: "**AI review replies** writes an answer to a Google review you find or paste. You can change it, copy it and post it yourself.",
      },
      {
        title: "Make a review link",
        text: "**Review link and QR code** finds the business on Google Maps and makes a link that opens the review box. You also get a QR code as PNG, SVG or PDF, with your own colours and logo.",
      },
      {
        title: "Write meta tags",
        text: "**AI meta tag writer** reads a public web page and gives three titles and descriptions to choose from. It also checks the tags the page has now.",
      },
      {
        title: "Check for suspension risk",
        text: "**Suspension checker** compares a Business Profile with Google's rules. Type the name, press **Check the listing** and wait 10 to 30 seconds. You get a risk score, 19 checks with what to do, and the report as a PDF or Word file.",
        shot: { name: "free-tools-suspension", alt: "The suspension checker with the box for a business name", caption: "Type a name and city, or paste a Maps link." },
      },
      {
        title: "Move to the app for more",
        text: "Teammates find these tools in the app too, with higher limits, once an admin switches them on. Sign in with the account your admin made for you.",
      },
    ],
    tips: [
      "Send a client straight to one tool: each has its own public address.",
      "Results are not kept, so copy or download what you need before you close the page.",
      "Read every AI text before you use it, the same as any draft.",
    ],
    faq: [
      { q: "What are the limits?", a: "For one network, every 15 minutes: 10 review replies, 30 business searches, 5 pages of meta tags and 5 suspension checks. Each tool also has a daily limit for all visitors together." },
      { q: "It says the limit is reached. What now?", a: "Wait 15 minutes. People on the same office network share the limit, so a colleague may have used it. If the message says the limit is for today, try again tomorrow or sign in." },
      { q: "Do the tools post anything on Google?", a: "No. They never sign in to your Google account. You copy or download the result and use it yourself." },
      { q: "Can the checker see every suspension?", a: "No. It sees what the public sees, so it can tell when a listing is gone from Google Maps. When the listing is still visible but the owner is locked out, only the owner can see that." },
    ],
    related: ["ai-review-replies", "review-link-qr", "suspension-check"],
    keywords: ["free", "no account", "public", "visitor", "limits", "suspension checker", "tools"],
  },
];

export default guides;
