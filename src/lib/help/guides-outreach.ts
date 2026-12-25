import type { Guide } from "./types";

const guides: Guide[] = [
  {
    slug: "connect-a-mailbox",
    title: "Connect a mailbox",
    summary: "Add the email account your campaigns are sent from, set how many emails it may send and when, and check that it works.",
    icon: "mailboxes",
    open: { href: "/mailboxes", label: "Open Mailboxes" },
    access: { tool: "outreach" },
    need: [
      "An email account you are allowed to send from: Gmail, Google Workspace, Microsoft 365, Outlook.com, Zoho, Hostinger or another host.",
      "For Gmail with a password: 2-Step Verification turned on in the Google account, and an App Password made there.",
      "For another email host: its SMTP and IMAP server names, from the host's help pages.",
      "For Google or Microsoft sign-in: an admin must first save that provider's app details in **Settings**.",
    ],
    steps: [
      {
        title: "Pick how the account connects",
        text: "Open **Mailboxes** and press **Add mailbox**. Choose **SMTP / IMAP** to use a password, **Google (OAuth)** to sign in with Google, or **Microsoft (OAuth)** to sign in with Microsoft. If a sign-in option says it is not set up yet, ask an admin, or use **SMTP / IMAP** with a Google App Password.",
        shot: { name: "connect-a-mailbox-types", alt: "The Add mailbox page with three connection cards and the connection form", caption: "Three ways to connect. The password form opens first." },
      },
      {
        title: "Sign in, or type the login",
        text: "With Google or Microsoft, press the continue button, sign in and allow sending and reading mail. With a password, choose your **Email provider**, then fill in **Email address** and **Password / App Password**. The server fields are filled in for the known providers. Keep **IMAP host** filled in, because replies and bounces cannot be found without it.",
      },
      {
        title: "Set the daily limit and sending hours",
        text: "Under **Sending rules**, **Daily limit** is the most campaign emails this mailbox sends in a day, and it starts at 30. **Min gap (seconds)** and **Max gap (seconds)** set the random wait between two emails. **Send from**, **Send until**, **Sending days** and **Timezone** decide when emails may go out. After a Google or Microsoft sign-in you find the same fields on the mailbox's own page.",
        shot: { name: "connect-a-mailbox-rules", alt: "The sending rules of a mailbox with limit, gaps, hours, days and warm-up", caption: "The rules belong to this mailbox and apply to every campaign that uses it." },
      },
      {
        title: "Keep warm-up on for a new account",
        text: "**Warm-up ramp** starts with a few emails a day and adds more each day until the daily limit is reached. **Start at (emails/day)** and **Add per day** set the pace. With the usual numbers, 5 a day plus 2 more each day, a limit of 30 is reached in about two weeks.",
      },
      {
        title: "Add your name and signature, then save",
        text: "**Sender name** is what people see as the From name, and **Signature** is added under every email. Press **Test login & save mailbox**. The login is tried first, and nothing is saved if it fails. On a mailbox that is already connected, press **Save rules** instead.",
      },
      {
        title: "Send yourself a test",
        text: "On the mailbox page, go to **Send a test email**, check the address and press **Send test**. Look in the inbox and in the spam folder. Then press **Check DNS** under **Domain health** to see if the domain's mail records are in place.",
        shot: { name: "connect-a-mailbox-page", alt: "A mailbox page with its numbers, sending rules, test email and domain health", caption: "Each mailbox has its own page with today's count, a test email and a domain check." },
      },
      {
        title: "Pause it or fix it later",
        text: "Press **Pause** to stop campaign emails from this mailbox, and **Resume sending** to start again. If the sign-in stops working, the status changes to error and no more emails go out. Correct the login or reconnect the account, then press **Test connection** to make it active again.",
      },
    ],
    tips: [
      "For cold emails, about 30 to 50 a day from one mailbox is common practice. To send more, add another mailbox instead of raising the limit.",
      "Replies you write in **Inbox** go out right away, also outside the sending hours, but they count towards the mailbox's number for today.",
      "Leave **Save a copy in the Sent folder (over IMAP)** off for Gmail and Outlook. They already keep a copy, so every email would show twice.",
    ],
    faq: [
      { q: "Why does my mailbox send fewer emails than its limit?", a: "Warm-up is probably still running. The **Sent today** column shows how many it may send today, and the full limit under it. Sending hours, sending days and the gap between emails also hold it back." },
      { q: "Are replies still read while a mailbox is paused?", a: "No. A paused mailbox does not send and is not checked for new mail. After you resume it, the inbox is checked again." },
      { q: "What happens to follow-ups if I delete a mailbox?", a: "They move to another mailbox of the same campaign, if it has one, and no longer go out in the original email thread. The replies this mailbox received are deleted, and the history of sent emails stays." },
      { q: "Can my colleagues send from my mailbox?", a: "No. A campaign sends only from mailboxes of the person who owns the campaign. Admins can see and manage every mailbox." },
    ],
    related: ["create-a-campaign", "workspace-settings", "sales-dashboard"],
    keywords: ["email account", "smtp", "imap", "gmail", "outlook", "app password", "warm-up", "daily limit"],
  },
  {
    slug: "import-contacts",
    title: "Import contacts from a file",
    summary: "Bring in contacts from a CSV or Excel file, tell PitchGix what each column means, and save them to a list.",
    icon: "upload",
    open: { href: "/contacts/import", label: "Open Import contacts" },
    access: { tool: "outreach" },
    need: [
      "A .csv or .xlsx file of up to 30 MB, with the column names in the first row.",
      "At least one column with email addresses.",
      "For a Contact Details Finder export: the Best email column turned on before you export, because by default it exports only the domain.",
    ],
    steps: [
      {
        title: "Choose the file",
        text: "Open **Contacts** and press **Import CSV / Excel**. Drop your file on the box, or click the box to choose it. The file is read in your browser. In an Excel file, put your contacts on the first sheet.",
        shot: { name: "import-contacts-upload", alt: "The Import contacts page with a large box to drop a file on", caption: "Drop a CSV or Excel file here. Nothing is saved yet." },
      },
      {
        title: "Pick the email columns",
        text: "Under **Email columns**, click a column to add it or take it away. The number on it shows which one is tried first. Usually you want one contact per row, which uses the first email found. Choose **Every email in those columns** to make a contact from each address.",
        shot: { name: "import-contacts-mapping", alt: "The column mapping step with numbered email columns and a menu for each field", caption: "PitchGix guesses the columns from their names. Correct any that are wrong." },
      },
      {
        title: "Match the other columns",
        text: "Check **First name**, **Last name**, **Domain**, **Website**, **Company / site name** and the other fields, and choose the right column for each. If your file has the whole name in one column, use **Full name (split into first / last)**. Leave a field on **- not used -** when the file does not have it.",
      },
      {
        title: "Decide about names and extra columns",
        text: "**Guess first name from the email** fills in a first name when the row has none, so john.smith@ becomes John. Shared addresses such as info@ stay without a name. **Keep all other columns as custom fields** saves the rest of the file, so you can use those values in your emails.",
      },
      {
        title: "Check the preview",
        text: "**Preview** shows the first 8 contacts. The line above them tells you how many will be imported, how many rows have no valid email, and how many addresses are in the file twice. If the numbers look wrong, go back up and change the columns.",
      },
      {
        title: "Choose a list and tags",
        text: "Under **Save to**, keep **+ New list** and give it a name in **New list name**, pick one of your own lists, or choose **No list**. You can also add words in **Tags (optional)**, separated by commas. A campaign gets its contacts from lists, so a list saves you a step later.",
        shot: { name: "import-contacts-save", alt: "The preview table and the Save to card with a list name, tags and the import button", caption: "Look at the preview, name the list, then start the import." },
      },
      {
        title: "Import and read the result",
        text: "Press the import button and keep the page open until **Import finished** appears. It tells you how many contacts are new, how many you already had, and how many cannot be emailed. Press **Open the list** to see them, or **Start a campaign** to go on.",
      },
    ],
    tips: [
      "Use one list per topic or per file. It makes a campaign easier to plan and to stop.",
      "To use a price, a rating or another extra column in an email, tick **Keep all other columns as custom fields** before you import.",
      "The import also checks if each email domain has a mail server. Contacts without one are marked invalid, so they do not bounce.",
    ],
    faq: [
      { q: "What happens to contacts I already have?", a: "They are not added twice. Their empty details are filled in from the file, the new tags are added, and they join the list you chose. Details you already had are not overwritten." },
      { q: "Will people who unsubscribed be emailed again?", a: "No. The import can add them as contacts, but anyone on the do-not-contact list is never emailed. The result tells you how many there are." },
      { q: "The import stopped partway. Do I start over?", a: "The rows before the one in the message are saved. Open the importer again with the same file and pick the list that was already made. Contacts that are already in are not added twice." },
      { q: "Why can I not pick a colleague's list?", a: "Contacts you import are yours, so they can only go into your own lists." },
    ],
    related: ["contacts-and-lists", "create-a-campaign", "do-not-contact"],
    keywords: ["csv", "excel", "xlsx", "upload", "spreadsheet", "columns", "duplicates", "contact details finder"],
  },
  {
    slug: "contacts-and-lists",
    title: "Work with contacts and lists",
    summary: "Find people, change many contacts at once, see everything that happened with one person, and group contacts into lists for campaigns.",
    icon: "contacts",
    open: { href: "/contacts", label: "Open Contacts" },
    access: { tool: "outreach" },
    need: [
      "Some contacts, from an import or added one by one.",
      "A plan for your groups, for example one list per topic.",
    ],
    steps: [
      {
        title: "Find the right people",
        text: "On **Contacts**, type an email, domain, name or company in the search box. You can also choose a list, a status or a tag. Press **Filter** to apply it and **Clear** to see everyone again. Type a tag exactly as it was saved.",
        shot: { name: "contacts-and-lists-contacts", alt: "The Contacts page with search, filters, bulk actions and a table of people", caption: "Search and filter at the top, actions for ticked contacts just above the table." },
      },
      {
        title: "Add one contact by hand",
        text: "Press **Add contact**. Only the email is required, and the domain is taken from it when you leave it empty. With **+ Add field** you can save your own details, such as a site's rating, and use them in emails. Pick a list under **Add to list** if you want, then press **Add contact**.",
      },
      {
        title: "Change many contacts at once",
        text: "Tick the contacts, or use **Select page** to tick all contacts on the page. Then choose **Add to list…**, **Check mail servers**, **Add to do-not-contact** or **Delete**, and press **Apply to selected**. When you add to a list, choose the list in the next box. A page holds 50 contacts, so repeat this for the next page.",
      },
      {
        title: "Open a contact to see the history",
        text: "Click an email address. **Timeline** shows every email, open, click, reply and bounce, newest first. **Campaigns** shows which campaigns the person is in and what is due next. Correct names and other details under **Details**, then press **Save contact**.",
        shot: { name: "contacts-and-lists-timeline", alt: "A contact page with the timeline on the left and the details form on the right", caption: "One page for each person: what happened, which campaigns, and their details." },
      },
      {
        title: "Make a list",
        text: "Open **Lists**. Under **New list**, type a name and press **Create list**. Then go back to your contacts and add people with **Add to list…**. A contact can be in more than one list.",
        shot: { name: "contacts-and-lists-lists", alt: "The Lists page with contact counts and the New list form", caption: "The Lists page shows how many contacts each list holds and how many are active." },
      },
      {
        title: "Check and tidy your lists",
        text: "On **Lists**, **Contacts** is everyone in the list, and **Emailable** leaves out people who unsubscribed, bounced or have an invalid address. Click a list to see its contacts. While you look at one list, the actions also offer **Remove from this list**.",
      },
    ],
    tips: [
      "Click a column heading to sort the table. Click it again to turn the order around.",
      "The **Columns** button at the top right of a table lets you hide columns. Drag the edge of a heading to make a column wider.",
      "Run **Check mail servers** on old contacts before a campaign. It marks addresses that would only bounce.",
    ],
    faq: [
      { q: "Does deleting a list delete its contacts?", a: "No. Only the list goes away and the contacts stay in **Contacts**. Deleting the contacts themselves cannot be undone." },
      { q: "What do the contact statuses mean?", a: "Active contacts can be emailed. Unsubscribed people asked to stop, bounced addresses refused an email for good, and invalid means that the email domain has no mail server." },
      { q: "Can other people see my contacts?", a: "Other members cannot. Each person has their own contacts and lists. Admins see everyone's, with the name of the person who added them." },
    ],
    related: ["import-contacts", "create-a-campaign", "do-not-contact"],
    keywords: ["people", "leads", "search", "filter", "tags", "bulk", "timeline", "groups"],
  },
  {
    slug: "email-templates",
    title: "Write email templates",
    summary: "Save an email once and use it again in any campaign, with each person's own details filled in.",
    icon: "templates",
    open: { href: "/templates", label: "Open Templates" },
    access: { tool: "outreach" },
    need: [
      "The email you want to reuse, or a rough idea of it. A starter pitch is filled in for you.",
      "Some contacts, if you want to preview the email with real people.",
    ],
    steps: [
      {
        title: "Start a new template",
        text: "Open **Templates** and press **New template**. A starter pitch is already there, so you can change it instead of starting from an empty page. Give it a clear name in **Template name**. The people you email never see this name.",
      },
      {
        title: "Write the subject and the text",
        text: "Fill in **Subject** and **Body**. The small bar above the text has bold, italic, underline, lists and links. Your signature and the unsubscribe line are added when the email is sent, so leave them out.",
        shot: { name: "email-templates-editor", alt: "The template editor with the name, subject and body on the left and a preview on the right", caption: "Write on the left and see the finished email on the right." },
      },
      {
        title: "Put in personal details",
        text: "Click where the detail should go, then choose it under **+ Insert variable**. You can use the name, domain, company and more, and also the custom fields of your contacts. In the subject, type the variable yourself, for example {{domain}}.",
      },
      {
        title: "Add a fallback for missing details",
        text: "Not every contact has a first name. Write {{first_name|there}} and people without one are greeted with \"there\". In a campaign, a contact who has no value for a variable without a fallback does not get that email and is marked failed.",
      },
      {
        title: "Vary the wording",
        text: "Write a few options in single curly brackets with a line between them, like {Hi|Hello}. Each contact gets one of them. This works in the subject and in the text.",
      },
      {
        title: "Check the preview and the tips",
        text: "In the menu next to **Preview**, choose the sample data or one of your newest contacts. A yellow note tells you when a detail is missing for that person. **Inbox tips** warns you about things like too many links, pictures, capital letters or a very long text.",
        shot: { name: "email-templates-preview", alt: "The email preview for one contact with the Inbox tips under it", caption: "Switch between contacts to see how names and wording change." },
      },
      {
        title: "Save it and use it",
        text: "Press **Create template**. In a new campaign, choose it under **Start from a template (optional)**. In a campaign you are already writing, choose it under **Load a template…**. Use **Duplicate** on a template to make a second version of it.",
      },
    ],
    tips: [
      "Keep a first email under about 150 words with one or two links at most. Short emails get more answers.",
      "Choose a contact without a first name in the preview. It shows you right away if a fallback is missing.",
      "Do not use link shorteners. The full address looks more honest.",
    ],
    faq: [
      { q: "If I change a template, do my campaigns change too?", a: "No. A campaign keeps its own copy of the text. Change the email in the campaign's **Sequence** tab instead." },
      { q: "Are the inbox tips rules I must follow?", a: "No. They are common outreach practice, not Google rules, and they never stop you from saving or sending." },
      { q: "Can my team use my templates?", a: "Other members cannot see them. Only you and admins can. To share an answer to a common question with the team, make a saved reply in **Reply Desk**." },
    ],
    related: ["create-a-campaign", "contacts-and-lists", "reply-desk"],
    keywords: ["template", "variables", "personalize", "fallback", "spintax", "subject line", "preview"],
  },
  {
    slug: "create-a-campaign",
    title: "Create and start a campaign",
    summary: "Send a first email and automatic follow-ups to a list of contacts, spread over your mailboxes, and stop for everyone who replies.",
    icon: "campaigns",
    open: { href: "/campaigns/new", label: "Open New campaign" },
    access: { tool: "outreach" },
    need: [
      "At least one connected mailbox that is active.",
      "A list with the contacts you want to email.",
      "The text of your first email, or a saved template.",
    ],
    steps: [
      {
        title: "Name it and choose the mailboxes",
        text: "Open **Campaigns** and press **New campaign**. Fill in **Campaign name** and tick the accounts under **Send from these mailboxes**. First emails are shared between them. A contact's follow-ups come from the mailbox that sent them the first email.",
        shot: { name: "create-a-campaign-new", alt: "The New campaign page with a name, mailboxes, tracking and stopping rules", caption: "Choose who sends, what is tracked and when to stop." },
      },
      {
        title: "Set tracking and stopping rules",
        text: "Choose if you want **Track opens**, **Track link clicks** and **Unsubscribe link + address**. Keep **Stop when the contact replies** on, so nobody gets a follow-up after answering. **Skip contacts active in another campaign** prevents emailing the same person from two campaigns at once.",
      },
      {
        title: "Create it",
        text: "Pick a template under **Start from a template (optional)**, or leave it on **Blank email**. Then press **Create campaign & write the emails**. Nothing is sent yet, and you can change everything on the next page.",
      },
      {
        title: "Write the emails and follow-ups",
        text: "In the **Sequence** tab, write **Email 1**. Press **+ Add follow-up** for each reminder and set how many days and hours to wait after the email before it. Leave a follow-up's subject empty to send it as a reply in the same thread. Press **Save sequence** when you are done, with up to 20 emails in all.",
        shot: { name: "create-a-campaign-sequence", alt: "The Sequence tab with the first email, a follow-up and a preview", caption: "Each follow-up waits the time you set and goes only to people still in the sequence." },
      },
      {
        title: "Send yourself a test",
        text: "Click the email you want to try. Under **Send a test of this step**, choose who to fill the details with in **Fill variables with**, and press **Send test**. Tests use the saved version, so save first. Tests are not tracked and do not count in the campaign.",
      },
      {
        title: "Add the contacts",
        text: "Open the **Contacts** tab. Under **Add contacts from a list**, choose a list and press **Add to campaign**. The message tells you how many were added and why others were skipped, for example because they unsubscribed or are on the do-not-contact list.",
        shot: { name: "create-a-campaign-contacts", alt: "The Contacts tab of a campaign with a list chooser and the people already added", caption: "Add one or more lists. Each person is added only once." },
      },
      {
        title: "Start sending",
        text: "Press **Start campaign** and confirm with **Start sending**. You need a subject in the first email, an active mailbox and at least one contact. Emails begin within a few minutes if the mailbox is inside its sending hours. They go out one by one, within its daily limit.",
      },
    ],
    tips: [
      "Start with a small list. If many emails bounce, stop and check your contacts before you go on.",
      "Two or three short follow-ups a few days apart are enough for most campaigns.",
      "Choose real people in the preview, and look for the yellow note about missing details. Those contacts would not be emailed.",
    ],
    faq: [
      { q: "I started the campaign but nothing is sent. Why?", a: "Check that the mailbox is active, that it is a sending day inside its hours, and that today's limit is not used up. If a red message says that the sending engine has not run, tell an admin." },
      { q: "Can I change the emails after starting?", a: "Yes. Save the sequence again and emails that have not gone out yet use the new text. If you add a follow-up, contacts who already finished the sequence get it too, but not those who replied, unsubscribed or bounced." },
      { q: "Can I add more contacts later?", a: "Yes, as long as the campaign is not completed. For a completed campaign, press **Duplicate** and add the new contacts to the copy." },
      { q: "In what order are emails sent?", a: "Follow-ups that are due go before new first emails. With a small daily limit, new contacts may have to wait a little longer." },
    ],
    related: ["track-a-campaign", "connect-a-mailbox", "email-templates"],
    keywords: ["sequence", "follow-up", "cold email", "outreach", "send", "start", "bulk email"],
  },
  {
    slug: "track-a-campaign",
    title: "Follow a campaign's results",
    summary: "Read opens, clicks, replies and bounces, see where each contact is, and pause or resume when you need to.",
    icon: "target",
    open: { href: "/campaigns", label: "Open Campaigns" },
    access: { tool: "outreach" },
    need: [
      "A campaign that has started and has sent some emails.",
      "For opens and clicks: tracking turned on in the campaign, and a public web address for PitchGix, which an admin sets in **Settings**.",
    ],
    steps: [
      {
        title: "Compare your campaigns",
        text: "**Campaigns** lists every campaign with its status and its numbers for **Sent**, **Opened**, **Clicked**, **Replied** and **Bounced**. Opened and clicked are shares of the emails sent. Replied is the number of people who answered. Click a heading to sort, or a name to open the campaign.",
        shot: { name: "track-a-campaign-list", alt: "The Campaigns page with a table of campaigns and their numbers", caption: "All campaigns side by side, with the number of contacts still in progress." },
      },
      {
        title: "Read the overview",
        text: "The **Overview** tab shows the totals of one campaign. Under **Opened** and **Clicked** you also see how many looked automatic and were not counted. **Bounced** turns red above 3 percent, which is a sign to stop and check your contacts.",
        shot: { name: "track-a-campaign-overview", alt: "A campaign overview with six key numbers, results per email and contact statuses", caption: "The totals first, then the result of each email in the sequence." },
      },
      {
        title: "See which email works",
        text: "**Per email** gives the numbers for the first email and for each follow-up. If the first email is opened but nobody replies, work on the text. If a follow-up brings most of the replies, use the same idea earlier next time.",
      },
      {
        title: "Look at the contacts",
        text: "Open the **Contacts** tab and choose a status, then press **Filter**. **Progress** shows how many emails a person got, and **Next email** shows when the next one is due. A short reason under the status tells you why someone was stopped or failed.",
        shot: { name: "track-a-campaign-contacts", alt: "The contacts of a campaign with status, progress, next email and mailbox", caption: "Every contact has a status, and a reason when something stopped." },
      },
      {
        title: "Act on some contacts",
        text: "Tick the people and choose **Stop (no more emails)**, **Resume stopped / failed** or **Remove from campaign**. Then press **Apply to selected**. Resume continues where the person left off. It skips people who replied, bounced or unsubscribed.",
      },
      {
        title: "Pause and resume the campaign",
        text: "Press **Pause** and confirm with **Pause campaign**. No first emails or follow-ups go out until you press **Resume**. Follow-ups that became due in the meantime are then sent within the mailbox's normal hours and limit.",
      },
      {
        title: "When it is finished",
        text: "A campaign becomes completed when no contact has an email left to get. To run it again for new people, press **Duplicate**. The copy has the same emails, settings and mailboxes, but no contacts.",
      },
    ],
    tips: [
      "Judge a campaign by its replies. Opens are an estimate, because some mail apps block pictures or load them in advance.",
      "In **Recent activity**, grey entries marked \"bot?\" are automatic opens and clicks. They are not counted in the results.",
      "Fix a missing detail on a failed contact first, then use **Resume stopped / failed** to send the email.",
    ],
    faq: [
      { q: "How are automatic opens and clicks found?", a: "An open or click by a known security scanner, or within the first seconds after sending, is treated as automatic. The time is 20 seconds unless an admin changes **Bot window (seconds)** in **Settings**. No filter is perfect, so read these numbers as a guide." },
      { q: "Why do I see no opens or clicks at all?", a: "Tracking may be off in the campaign's **Settings** tab. A blue message on the campaign tells you when PitchGix has no public address yet. In that case emails go out without tracking, but replies and bounces are still found." },
      { q: "How fast does a reply show up?", a: "Active mailboxes are checked every few minutes, 5 unless an admin changed it. The person's follow-ups then stop, if you kept that rule on." },
    ],
    related: ["create-a-campaign", "inbox-replies", "sales-dashboard"],
    keywords: ["results", "statistics", "open rate", "reply rate", "bounce", "pause", "resume", "bot"],
  },
  {
    slug: "do-not-contact",
    title: "Keep a do-not-contact list",
    summary: "Make sure that people and companies who should not hear from you are never emailed, by anyone in your workspace.",
    icon: "block",
    open: { href: "/suppression", label: "Open Do-not-contact" },
    access: { tool: "outreach" },
    need: [
      "The email addresses or domains you want to block.",
      "To remove an entry: a good reason to believe that the person wants to hear from you.",
    ],
    steps: [
      {
        title: "Know what is added for you",
        text: "Open **Do-not-contact**. People who use the unsubscribe link, people who reply asking you to stop, and addresses that bounce for good are added automatically. The list is checked before every campaign email and before every reply from the inbox.",
        shot: { name: "do-not-contact-list", alt: "The Do-not-contact page with blocked addresses, reasons and the form to block more", caption: "Each entry shows why it is blocked and since when." },
      },
      {
        title: "Block addresses yourself",
        text: "Under **Block emails or domains**, type or paste into **Emails or domains**, one per line or separated by commas. You can add up to 5,000 at a time. Write the reason in **Note (optional)** and press **Add to do-not-contact**.",
        shot: { name: "do-not-contact-block", alt: "The form to block emails or domains, filled in with two entries and a note", caption: "Paste many addresses at once and add a note for later." },
      },
      {
        title: "Block a whole company",
        text: "Type only the domain, for example competitor.com, to block every address at it. Contacts who are waiting for an email in a running campaign are stopped right away. Addresses at a subdomain, such as mail.competitor.com, need their own entry.",
      },
      {
        title: "Block from your contacts",
        text: "On **Contacts**, tick the people, choose **Add to do-not-contact** and press **Apply to selected**. Their own page then shows a note that the address is never emailed.",
      },
      {
        title: "Find an entry",
        text: "Search for an email or domain, or choose a reason in the menu next to it, then press **Filter**. The reason is unsubscribed, bounced, manual or complaint. Manual means that someone blocked it by hand.",
      },
      {
        title: "Remove an entry",
        text: "Tick it, press **Remove selected** and confirm with **Remove**. The address can then be emailed again. If a campaign was stopped by a manual block, you can resume the person in its **Contacts** tab. Someone who unsubscribed or bounced cannot be resumed there.",
      },
    ],
    tips: [
      "Add a client's competitors and your current customers as domains before you start a big campaign.",
      "Never remove someone who unsubscribed unless they asked you to email them again.",
      "Write a note. In a few months it tells you and your admins why the entry is there.",
    ],
    faq: [
      { q: "Does blocking work for the whole team?", a: "Yes. A blocked address or domain is not emailed by any campaign, from any mailbox, whoever added it." },
      { q: "I blocked an address but do not see it in the list. Why?", a: "Members see only entries that match their own contacts. The address is still blocked. Admins see every entry." },
      { q: "Can I answer someone who is on the list?", a: "Not from the PitchGix inbox. Remove the entry first, but only if the person really wants your answer." },
    ],
    related: ["contacts-and-lists", "inbox-replies", "create-a-campaign"],
    keywords: ["unsubscribe", "block", "blacklist", "opt out", "suppression", "bounce", "stop emails"],
  },
  {
    slug: "sales-dashboard",
    title: "Read the sales dashboard",
    summary: "See on one page how your outreach is doing: what was sent today, who is waiting for an answer, and if sending works.",
    icon: "dashboard",
    open: { href: "/sales", label: "Open Sales dashboard" },
    access: { tool: "outreach" },
    need: [
      "At least one connected mailbox.",
      "A campaign that has sent emails. Before that, most of the page is empty.",
    ],
    steps: [
      {
        title: "Choose the period",
        text: "Open **Sales dashboard**. At the top right, choose 7, 30 or 90 days. The choice changes the key numbers and the chart. The other parts of the page always show the latest state.",
        shot: { name: "sales-dashboard-overview", alt: "The sales dashboard with four key numbers, waiting replies and the sending engine", caption: "Key numbers on top, then the work that is waiting for you." },
      },
      {
        title: "Read the four key numbers",
        text: "**Sent today** compares today's emails with what your active mailboxes may send today. **Open rate**, **Reply rate** and **Bounce rate** are for the period you chose. The small coloured figure is the change from the period before it. Bounce rate turns red above 3 percent.",
      },
      {
        title: "Answer the people who wait",
        text: "**Replies waiting for you** lists the 6 newest conversations that need an answer, with the deal stage and any price found in the reply. Click a person to answer. **Open inbox** shows all of them.",
        shot: { name: "sales-dashboard-waiting", alt: "The Replies waiting for you table with contact, message, stage, price and time", caption: "Start here in the morning. The newest replies are on top." },
      },
      {
        title: "Check that sending works",
        text: "**Sending engine** says **Running** when it worked within the last 10 minutes. If it says **Not running**, no campaign emails go out and replies are not read, so tell an admin. Below it, each mailbox shows how much of today's limit is used. Yellow means that it is still warming up.",
      },
      {
        title: "See what just happened",
        text: "**Live activity** shows the latest opens, clicks, replies, bounces and unsubscribes. Opens and clicks that look automatic are left out. Click an email address to see that person's full history.",
      },
      {
        title: "Look at the trend and the campaigns",
        text: "**Emails sent per day** draws one bar per day. Point at a bar for its number, or open **Show as table**. Next to it, **Campaigns** shows your 8 newest campaigns, and **View all** opens the full list.",
        shot: { name: "sales-dashboard-trend", alt: "The bar chart of emails sent per day next to a table of campaigns", caption: "A gap in the bars is often a weekend or a paused mailbox." },
      },
    ],
    tips: [
      "Compare rates only when enough emails were sent. With 10 emails, one reply already moves the rate by 10 points.",
      "A high bounce rate harms your mailbox. Pause the campaign and check its contacts first.",
      "Click a mailbox under **Sending engine** to change its limit or its hours.",
    ],
    faq: [
      { q: "Whose numbers are these?", a: "Members see only their own campaigns and mailboxes. Admins see the numbers of the whole workspace." },
      { q: "Why is the number of sent emails higher than in my campaigns?", a: "Replies you write in the inbox are counted here too. The page of a campaign counts only that campaign's emails." },
      { q: "How is this different from the main dashboard?", a: "The main **Dashboard** covers every tool you may use. This page is only about outreach." },
    ],
    related: ["track-a-campaign", "inbox-replies", "dashboard"],
    keywords: ["overview", "statistics", "kpi", "sent today", "reply rate", "sending engine", "report"],
  },
  {
    slug: "inbox-replies",
    title: "Answer replies in the inbox",
    summary: "Read every reply to your campaigns in one place and answer in the same email thread, with saved replies and AI drafts to help.",
    icon: "inbox",
    open: { href: "/inbox", label: "Open Inbox" },
    access: { tool: "outreach" },
    need: [
      "A connected mailbox that can read mail. An SMTP mailbox needs its IMAP details filled in.",
      "A campaign that has sent emails. Only answers to emails sent by PitchGix show up here.",
      "For AI help: an OpenAI key that an admin saves in **Settings**, under **AI replies**.",
    ],
    steps: [
      {
        title: "Start with the ones that wait",
        text: "Open **Inbox**. **Needs reply** shows conversations where the other person wrote last. **Unread**, **All** and **Done** show the rest. Replies arrive a few minutes after they reach your mailbox.",
        shot: { name: "inbox-replies-list", alt: "The Inbox with tabs, priority filters and a list of conversations", caption: "Each row shows the last message, its priority, the deal stage and a price if one was found." },
      },
      {
        title: "Narrow the list",
        text: "Type a name, an email address or words into **Search mail**. **Filter and sort** above the list shows one priority only, and **Highest priority first** puts urgent conversations on top. The AI sets the priority when someone opens a conversation, so new ones are found under **Not read yet**.",
      },
      {
        title: "Open a conversation",
        text: "Click a row to read the whole exchange, with your campaign emails and their answers. The **Deal** card on the right holds the stage and the prices, and you can change them there. A price in a reply is pointed out for you.",
        shot: { name: "inbox-replies-conversation", alt: "A conversation with messages, the AI help box, the reply box and the deal card", caption: "The messages and your answer on the left, the deal on the right." },
      },
      {
        title: "Let the AI read it first",
        text: "**AI help** sums up what the person wants, lists their questions and gives a priority. Under **Suggested saved replies**, press **Insert** to put one in your answer. If you see a note that AI help is off, everything else on the page still works.",
      },
      {
        title: "Write your answer",
        text: "Type in the reply box. Type / and part of a name to find a saved reply, then press Enter to insert it with the person's details filled in. A gap such as [final_price?] means that PitchGix has no value for it. Fill in every gap, because the reply is not sent while one is left.",
        shot: { name: "inbox-replies-saved", alt: "The reply box with a slash typed and a list of saved replies open under it", caption: "Type / to pick a saved reply without leaving the box." },
      },
      {
        title: "Or ask for a draft",
        text: "Say how to answer if you like, for example \"offer 10% off\", and press **Draft reply with AI**. Prices and other facts come only from your own facts in **Knowledge** and from the deal. Anything it does not know is left as a gap. If the draft replaced your own text, **Undo** brings it back.",
      },
      {
        title: "Send it",
        text: "Check the mailbox it goes out from and press **Send reply**. It is sent right away in the same thread, with your signature and their message below it. If you wrote the answer yourself, you can press **Save this reply as a saved reply** afterwards to use it again.",
      },
      {
        title: "Finish the conversation",
        text: "After you answer, it leaves **Needs reply**. If no answer is needed, press **Mark done**. A new message from the same person brings it back, and **Reopen** does that by hand.",
      },
    ],
    tips: [
      "Always read an AI draft before you send it. Nothing goes out until you press send.",
      "The links under the list show auto-replies, stop requests and bounces. They open the **Mail log**, which keeps them out of your inbox.",
      "Add your prices and rules to **Knowledge**, so drafts come with fewer gaps.",
    ],
    faq: [
      { q: "Why can I not answer this person?", a: "If they unsubscribed, bounced or are on the do-not-contact list, PitchGix does not email them. If only your mailbox is paused or has an error, fix it on the **Mailboxes** page or send from another one." },
      { q: "A reply is in my mailbox but not in the inbox. Why?", a: "Only answers to emails that PitchGix sent from that mailbox in the last 90 days are shown. The mailbox must be active and able to read mail. Also look in the **Mail log**, because out-of-office notes and stop requests are kept there." },
      { q: "Does the reply count towards my daily limit?", a: "It is always sent right away, also when the limit is reached. It does count as one of the emails sent today, so one campaign email less may go out." },
      { q: "Who can see my conversations?", a: "You and admins. Other members see only their own contacts and mailboxes." },
    ],
    related: ["reply-desk", "deals-pipeline", "do-not-contact"],
    keywords: ["answer", "respond", "conversation", "ai draft", "saved reply", "mail log", "auto-reply", "unread"],
  },
  {
    slug: "reply-desk",
    title: "Save answers in the Reply Desk",
    summary: "Keep ready answers for common questions and the facts behind them, so you and the AI answer faster and always the same way.",
    icon: "replyDesk",
    open: { href: "/reply-desk", label: "Open Reply Desk" },
    access: { tool: "outreach" },
    need: [
      "The questions your clients ask most, with the answers you give.",
      "Your facts, such as prices, payment methods and delivery times.",
      "For AI suggestions and drafts: an OpenAI key that an admin saves in **Settings**. Saved replies work without it.",
    ],
    steps: [
      {
        title: "Start a saved reply",
        text: "Open **Reply Desk** and press **New saved reply**. Give it a **Title** that you will recognise, and pick or type a **Category**. In **Shortcut**, choose a short word such as price, so you can find it fast by typing /price.",
        shot: { name: "reply-desk-editor", alt: "The New saved reply page with title, category, shortcut, text and a preview", caption: "The preview shows the reply with sample details filled in." },
      },
      {
        title: "Write the text",
        text: "Type the answer in **Reply text**. Click a label under the box to put in the person's name, the deal website, a price and more. Write {{first_name|there}} to use another word when the name is missing. Without one, you see a gap to fill in before you send.",
      },
      {
        title: "Choose who can use it",
        text: "**Whole team** lets everyone with access to the Reply Desk use it. **Only me** hides it from other members, but admins can still see it. Press **Save reply**.",
      },
      {
        title: "Use it in the inbox",
        text: "Open a conversation in **Inbox**, type / in the reply box and start typing the shortcut or the title. Press Enter to insert it. You can change the text before sending, and the saved reply stays as it was.",
      },
      {
        title: "See which answers work",
        text: "The **Saved replies** tab shows how often each one was used. **Got a reply** is the share of people who answered within 14 days, shown after 3 uses in the inbox. **Deals agreed** counts the deals that were agreed, published or paid afterwards.",
        shot: { name: "reply-desk-list", alt: "The saved replies table with category, uses, reply share and agreed deals", caption: "Sort by a column to find your best answers." },
      },
      {
        title: "Add your facts",
        text: "Open the **Knowledge** tab. Under **Add a fact**, choose a **Topic** such as Prices, write one clear fact with exact numbers in **Fact**, and press **Add fact**. AI drafts take prices, times and rules only from here and from the deal, so they do not make them up.",
        shot: { name: "reply-desk-knowledge", alt: "The Knowledge tab with facts grouped by topic and the form to add one", caption: "One fact per entry, grouped by topic." },
      },
      {
        title: "Keep it up to date",
        text: "Open a saved reply, change it and press **Save changes**. In **Knowledge**, press **Edit** next to a fact. Only the person who made a saved reply, or an admin, can change it. Others can press **Duplicate** to make their own copy.",
      },
    ],
    tips: [
      "Change a price in **Knowledge** first, then in the saved replies that mention it.",
      "One question per saved reply works best. You can insert several into one answer.",
      "After you send your own answer in the inbox, you can save it as a saved reply with one click. It is personal until you share it.",
    ],
    faq: [
      { q: "Can my colleagues see my facts?", a: "No. Facts are private to you, and admins can see them. The AI answers you get use only your own facts, so each person adds their own." },
      { q: "Why does it say that a shortcut is already used?", a: "Two replies that you can use cannot have the same shortcut. The message names the other reply. Choose another word or leave the field empty." },
      { q: "Why is there no number under Got a reply?", a: "It appears after 3 uses in the inbox. Replies copied from the Ask tab are counted as used, but not in the results." },
    ],
    related: ["ask-reply-desk", "inbox-replies", "browser-extension"],
    keywords: ["saved replies", "canned responses", "snippets", "knowledge", "facts", "shortcut", "faq"],
  },
  {
    slug: "ask-reply-desk",
    title: "Ask for the best answer",
    summary: "Paste a client's message from WhatsApp, LinkedIn or anywhere else and get your best saved replies, plus a ready answer when AI is on.",
    icon: "sparkle",
    open: { href: "/reply-desk/ask", label: "Open Ask" },
    access: { tool: "outreach" },
    need: [
      "The client's message, copied from the chat or email.",
      "Some saved replies in **Reply Desk**.",
      "For a written answer: an OpenAI key that an admin saves in **Settings**, and your facts in **Knowledge**.",
    ],
    steps: [
      {
        title: "Paste the message",
        text: "Open **Reply Desk**, then the **Ask** tab. Paste the message into the box under **Client's message**. You can paste several questions at once.",
      },
      {
        title: "Say where it came from",
        text: "Choose **WhatsApp**, **LinkedIn**, **Email** or **Other**, so the answer has the right style. Add the name in **Client name (optional)** to have it filled in.",
        shot: { name: "ask-reply-desk-question", alt: "The Ask tab with a pasted client message, the channel and the client name", caption: "Paste, pick the channel, and ask." },
      },
      {
        title: "Find the reply",
        text: "With AI on, you can say how to answer in the line below, for example to offer a package. Press **Find the best reply**, or Ctrl and Enter on your keyboard.",
      },
      {
        title: "Check the written answer",
        text: "**What they want** sums up the message. **Answer** has a text you can edit. A gap such as [turnaround?] means that your facts do not cover it, so fill it in. Then press **Copy answer** and paste it into the chat.",
        shot: { name: "ask-reply-desk-answer", alt: "The summary, the written answer with its facts, and the matching saved replies", caption: "The answer lists the facts it used, so you can check them." },
      },
      {
        title: "Or take a saved reply",
        text: "**Best saved replies** shows up to 3 matches with the client's name filled in. With AI on, a percentage says how well each one answers the message. Press **Copy** next to the one you like.",
      },
      {
        title: "Rate it and keep it",
        text: "Press **Yes** or **No** after the question if it helped. **Save this answer as a saved reply** keeps a good one for next time. It is saved only for you, and you can share it from its own page.",
      },
      {
        title: "Go back to an earlier question",
        text: "**Your recent questions** keeps your last 15 questions in reach. Click one to see its answer again. Questions are deleted after 90 days.",
      },
    ],
    tips: [
      "Read the answer before you paste it. PitchGix sends nothing to the client from here.",
      "The same gap comes back every time? Add the fact in **Knowledge** once and it is filled in from then on.",
      "The browser extension answers the same way next to your chat, so you do not have to switch tabs.",
    ],
    faq: [
      { q: "Does it work without AI?", a: "Yes, in a simpler way. You get saved replies that share words with the message, but no summary, no percentage and no written answer." },
      { q: "Where do the facts in the answer come from?", a: "Only from your own entries in **Knowledge**. If a price or a rule is not there, the answer has a gap instead of a guess." },
      { q: "Who can see what I ask?", a: "You and admins. Admins see the questions of all users and the answers they got." },
    ],
    related: ["reply-desk", "browser-extension", "inbox-replies"],
    keywords: ["whatsapp", "linkedin", "chat", "ai answer", "client question", "copy", "ask box"],
  },
  {
    slug: "deals-pipeline",
    title: "Track deals from reply to payment",
    summary: "See every deal on a board, move it from stage to stage, and keep prices, links and notes in one place.",
    icon: "deals",
    open: { href: "/deals", label: "Open Deals" },
    access: { tool: "outreach" },
    need: [
      "A reply to one of your campaigns, which opens a deal by itself, or a website you are already talking to.",
      "The prices you agreed on, and the client the post is for.",
    ],
    steps: [
      {
        title: "Let deals open by themselves",
        text: "When someone replies to a campaign, a deal opens in **Replied**. If the reply names a price, it is saved as the quoted price and the deal moves to **Price received**. Check that price, because it is the first amount found in the message.",
      },
      {
        title: "Add one by hand",
        text: "For a website you talk to outside a campaign, press **New deal**. Only **Website** is required. **Contact email** links the deal to one of your contacts, so add the contact first. Then press **Create deal**.",
      },
      {
        title: "Read the board",
        text: "Each column is a stage: **Contacted**, **Replied**, **Price received**, **Negotiating**, **Agreed**, **Published**, **Paid** and **Lost**. A card shows the website, the contact, the price and how many days it has been in that stage. The top of a column shows its total value.",
        shot: { name: "deals-pipeline-board", alt: "The deals board with a column for each stage, from Contacted to Agreed, and cards with prices", caption: "Cards that stay in a column for many days need a push." },
      },
      {
        title: "Move a deal",
        text: "Drag a card to another column. The new stage is saved right away and written down in the deal's history. You can also open the deal and change **Stage** there.",
      },
      {
        title: "Fill in prices and links",
        text: "Click a card to open it. **Quoted price** is what the site asks and **Final price** is what you agreed. Add the **Client**, the **Target URL** the link points to, and the **Published URL** when the post is live, as full links starting with https://. Then press **Save deal**.",
        shot: { name: "deals-pipeline-deal", alt: "A deal page with stage, prices, links and the activity history", caption: "The details on the left, everything that happened on the right." },
      },
      {
        title: "Write down what was said",
        text: "Under **Activity**, type call notes, terms or deadlines and press **Add note**. Stage changes, price changes and replies are added for you, with the date.",
      },
      {
        title: "Watch the totals",
        text: "Above the board you see **Open deals**, **Pipeline value**, **Agreed / published** and **Paid this month**. Use the search to find a website, client or email. Switch to **Table** to see all deals in rows that you can sort.",
        shot: { name: "deals-pipeline-table", alt: "The deals totals and the table view with quoted and final prices", caption: "The table is handy for comparing prices." },
      },
    ],
    tips: [
      "You can change the stage and prices without leaving a conversation. The **Deal** card is next to the messages in **Inbox**.",
      "Move a deal to **Lost** instead of deleting it. That keeps the history and your win rate correct.",
      "Enter the final price as soon as you agree. The totals use it instead of the quoted price.",
    ],
    faq: [
      { q: "Why was the price in a new reply not saved?", a: "A price is filled in only when the deal has none yet and is still in **Contacted** or **Replied**. It also needs a currency, like $80 or 150 USD. Otherwise type it in yourself." },
      { q: "Are different currencies added together?", a: "No. Totals are shown separately for each currency. You can use USD, EUR, GBP, INR, AUD and CAD." },
      { q: "What if someone replies after the deal was paid or lost?", a: "A new deal opens for that contact. The old one stays as it is." },
      { q: "Who can see my deals?", a: "You and admins. Admins can filter the board by the person who added the deal." },
    ],
    related: ["inbox-replies", "reply-desk", "sales-dashboard"],
    keywords: ["pipeline", "kanban", "stages", "negotiation", "price", "guest post", "payment", "crm"],
  },
];

export default guides;
