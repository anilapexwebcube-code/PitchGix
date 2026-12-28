// Help guides: the audits, the suspension check and the map rank scans.
import type { Guide } from "./types";

const guides: Guide[] = [
  {
    slug: "business-profile-audit",
    title: "Audit a Google Business Profile",
    summary: "Score a client's Google profile, reviews, map rank, website and speed out of 100. You get fix steps for your team and a report to share with the client.",
    icon: "audit",
    open: { href: "/gmb/audit", label: "Open Business Profile audit" },
    access: { tool: "gmb_audit" },
    need: [
      "The business name and city, and its website if it has one.",
      "One to three search terms customers would type. Without them the map rank and map visibility are not checked.",
      "The owner's dashboard on Google, or at least the public Maps listing, to read the profile details from.",
      "Optional: the PitchGix browser extension, which can read the public listing and its reviews for you.",
    ],
    steps: [
      {
        title: "Add the client",
        text: "Press **Add a client**. Type the name and city under **Find the business on Google** and pick the right listing, and the fields fill in. Add up to three search terms under **Search terms (up to 3)**, then press **Add client**.",
        shot: { name: "business-profile-audit-new-client", alt: "The form for adding a client, with its Google search box and search terms", caption: "Pick the listing from Google and the client's details are filled in for you." },
      },
      {
        title: "Fill in the profile",
        text: "On the client's page press **Run the first audit**. You can fill the form in three ways: **Fetch with extension** reads the public listing and up to 500 reviews, **Fill from Google listing** brings in the basics, or you type the details yourself. Under **Read from**, say whether you used the **Owner's dashboard** or the **Public Maps listing**.",
        shot: { name: "business-profile-audit-start", alt: "The start page of an audit with the ways to fill it in and the profile fields", caption: "Fill the profile from the extension, from Google, or by hand." },
      },
      {
        title: "Complete what is left and run it",
        text: "Add the photos, services and posts by hand, because neither the extension nor the Google lookup reads them. Leave a field empty if you do not know the answer: it is marked as not measured, never counted as zero. Then press **Run the audit** and keep the page open for one to two minutes.",
      },
      {
        title: "Read the report",
        text: "The top of the report shows the score out of 100 and a grade from A to E. **At a glance** sums up the main points, and further down you see the reviews, the map rank, the website and its speed. If an automatic check failed, press **Try again** next to it.",
        shot: { name: "business-profile-audit-report", alt: "The top of a finished audit report with the score, the grade and the main points", caption: "The score, the grade and the main points come first." },
      },
      {
        title: "Work through the issues",
        text: "**Issues and how to fix them** lists each problem with its fix steps and the points you gain by fixing it. Set the **Status** to **To do**, **Done** or **Not doing**, choose **Who** works on it, add a note and press **Save**. A teammate who is given an issue gets a notification.",
      },
      {
        title: "Run a follow-up",
        text: "After the fixes, go back to the client's page and press **Run a follow-up audit**. The form starts with the values from last time, so you only change what is different. The new report then has a **What changed since the last audit** part with the numbers before and now, what is fixed and what is new.",
      },
      {
        title: "Share or download it",
        text: "In the **Client report** card press **Create client link** to get a link that opens without signing in. The client sees the report without your fix steps, notes or names. **Download PDF** and **Download Word** save the report as a file.",
      },
    ],
    tips: [
      "Read the profile from the owner's dashboard when you can. The public listing does not reliably show posts or reviews without a reply.",
      "Fill in all five numbers under **Star breakdown (optional)** to see how many five-star reviews would lift the rating.",
      "Sign in to Google in your browser before you use the extension, because Google only shows all the reviews to people who are signed in.",
    ],
    faq: [
      { q: "Why does a check say it was not measured?", a: "The field was left empty, or the check needs something that is missing, such as a website or a search term. Add it and run a follow-up audit." },
      { q: "Can I take the client's link back?", a: "Yes. Press **Turn off link** in the report and the old link stops working. If you make a new one later, it has a different address." },
      { q: "Who can see my clients?", a: "You see the clients you added. An admin sees everyone's." },
      { q: "What happens when I delete a client?", a: "All of the client's audits, issues and shared links are deleted with it. This cannot be undone." },
    ],
    related: ["deep-audit", "browser-extension", "map-rank-scan"],
    keywords: ["GBP audit", "GMB audit", "local SEO", "score", "client report", "before and after", "fix list"],
  },
  {
    slug: "deep-audit",
    title: "Run a deep audit against competitors",
    summary: "Measure a business against the competitors around it: a rank map for up to five keywords, a head-to-head, review gaps and a fix plan in order.",
    icon: "layers",
    open: { href: "/gmb/deep-audit", label: "Open Deep audits" },
    access: { tool: "gmb_deep_audit" },
    need: [
      "The business name and city, or its Google Maps link.",
      "One to five keywords that customers search for.",
      "Enough grid credits: one for every map point and keyword. An admin sets the monthly limit for the whole team.",
    ],
    steps: [
      {
        title: "Pick the business",
        text: "Press **New deep audit**. Search by name and city or paste the Google Maps link, then choose the business. You can give the report its own name under **Report name (optional)**. Press **Continue** after each step.",
      },
      {
        title: "Choose the keywords",
        text: "Type a keyword in **Add a keyword** and press **Add**, up to five times. **Suggest** offers ideas that fit the business. Every keyword gets its own full rank map, so each one adds to the credits.",
      },
      {
        title: "Set the map coverage",
        text: "Choose the **Grid size** and the **Spacing between points**. **Dense** suits a busy centre, **City** is the usual choice, and **Metro** and **Wide** cover more ground. A 5 by 5 grid with three keywords uses up to 75 credits, and points on water or in a large park are left out.",
        shot: { name: "deep-audit-coverage", alt: "The map coverage step with grid size, spacing and the credits needed", caption: "The grid size and the number of keywords decide how many credits the audit uses." },
      },
      {
        title: "Tick the competitors",
        text: "The first three businesses Google shows are ticked for you. Change that as you like, up to eight, and star the one you want to beat. You can also go on without any, but then the report has no head-to-head.",
      },
      {
        title: "Set a goal and launch",
        text: "Pick a goal, such as **Show up in more areas** or **Get more calls**. It only changes the order of the fix plan. Check the credits in the summary and press **Launch the audit**.",
      },
      {
        title: "Let it finish",
        text: "Keep the page open while the profile and website are checked. The map scan carries on in the background if you leave. Parts of the report appear as soon as they are ready.",
      },
      {
        title: "Read the report",
        text: "Start with **What holds it back**, then look at the rank map for each keyword. **Where you can win** colours the map: green points are already in the top 3, amber ones are within reach, and red ones are hard. **Head-to-head** puts you next to the competitors you picked.",
        shot: { name: "deep-audit-report", alt: "The top of a deep audit report with the score and what holds the business back", caption: "The report opens with the score and the main things holding the business back." },
      },
      {
        title: "Use the plan and send it",
        text: "**The fix plan** splits the work into **This week** and **This month**, with the points each fix adds. To give the report to a client, press **Download PDF** or **Download Word** and send the file.",
        shot: { name: "deep-audit-fix-plan", alt: "The fix plan with tasks for this week and this month and their points", caption: "Each fix shows how many points it adds, so you know what to do first." },
      },
    ],
    tips: [
      "Star the competitor your client talks about most. It makes the report easier to discuss.",
      "Use **Run again** after a month of work. It measures the same business, keywords and grid again and keeps the old report.",
      "The profile audit inside the deep audit also shows up under the client in the Business Profile audit.",
    ],
    faq: [
      { q: "Why can't I continue or launch?", a: "Most often there are not enough grid credits left this month. Use a smaller grid or fewer keywords, or ask an admin to raise the limit." },
      { q: "Can I send a link instead of a file?", a: "There is no share button on this page, so send the PDF or the Word file. When a visitor gets a full audit through your audit widget, the email to them does contain a link." },
      { q: "Does running it again cost credits?", a: "Yes, the same number as the first time, because every point is searched again." },
      { q: "What does it leave out?", a: "Backlinks, search volumes and listings in other directories are not part of this audit." },
    ],
    related: ["business-profile-audit", "map-rank-scan", "audit-widget"],
    keywords: ["competitor audit", "rivals", "map pack", "local SEO", "grid credits", "fix plan", "head to head"],
  },
  {
    slug: "site-audit",
    title: "Audit a whole website",
    summary: "Read a client's website page by page and get a health score, grades for each area, every problem with its proof, and a plan to fix them.",
    icon: "globe",
    open: { href: "/gmb/site-audit", label: "Open Site audit" },
    access: { tool: "gmb_site_audit" },
    need: [
      "The address of the website. Its home page must open for visitors.",
      "Optional: a Google account that can see the site in Search Console or Analytics. An admin has to set up the Google connection in the settings first.",
      "Optional: an OpenAI key added by an admin for the ChatGPT check, and a DataForSEO login on the server for backlinks and search competitors.",
    ],
    steps: [
      {
        title: "Add the site",
        text: "Press **Add a site** and type the **Website address**. You do not need the https or www part. Then add the **Business name** and town if you like. Your answers are saved as you go, so you can stop and finish later.",
        shot: { name: "site-audit-wizard", alt: "The first step of a new site audit with the website address", caption: "Five short steps set up the audit, and your answers are kept as you go." },
      },
      {
        title: "Connect Google, or skip it",
        text: "Press **Connect Google** to add numbers from Search Console and Analytics. PitchGix can only read them. If you do not have access, press **Skip for now**; you can connect later in the site's settings.",
      },
      {
        title: "Choose how deep to look",
        text: "**Quick look** reads up to 100 pages, **Standard** up to 500 and **Deep** up to 1,500. Then check the summary and press **Start the audit**.",
      },
      {
        title: "Wait for the crawl",
        text: "PitchGix reads a few pages per second and follows the site's robots.txt rules. You can leave the page; a notification tells you when the audit is ready. **Stop this crawl** ends it early, and then no report is made.",
      },
      {
        title: "Read the overview",
        text: "The health score is the share of pages without a confirmed problem: 80 or more is healthy, and below 60 is poor. Under it, each area of the site has its own grade, which starts at 100 and loses points for every problem. **Top issues** shows what matters most.",
        shot: { name: "site-audit-overview", alt: "The overview of a site audit with the health score and the grades", caption: "The health score and the grades show which part of the site needs work." },
      },
      {
        title: "Work through the plan and the issues",
        text: "**Action plan** puts the fixes in order, with the reason, the steps and the pages. **Issues** lists every problem by how serious it is. If something is fine as it is, press **Ignore this check on the whole site**, give a reason if you like, and it stays hidden in later crawls until you press **Stop ignoring**.",
        shot: { name: "site-audit-issues", alt: "The list of issues with their severity and the pages they are on", caption: "Every issue names the pages it was found on." },
      },
      {
        title: "Crawl again and compare",
        text: "When the fixes are live, press **Crawl again**. From the second finished crawl on, the **Since your last crawl** card shows what is **No longer reported** and what is **Newly reported**. You can still open the older reports.",
      },
      {
        title: "Share the result",
        text: "In the **Client report link** card on the overview, press **Create the client link** and send it. The client gets a read-only report without the page table or your settings. The **PDF** and **Word** buttons at the top save it as a file.",
      },
    ],
    tips: [
      "Keep the page open until the end if you want the speed results. The report goes on without them if the page stays closed.",
      "**Export plan** saves the action plan as a spreadsheet file you can give to a developer.",
      "Each crawl has its own client link, so send a new one after you crawl again.",
    ],
    faq: [
      { q: "Why did the crawl fail?", a: "The home page could not be read. Check that the address is right, that the site is online and that it does not block visitors like PitchGix." },
      { q: "Can I read more than 1,500 pages?", a: "Yes. In the site's **Settings** tab you can set the **Page limit** anywhere from 20 to 2,000. It counts from the next crawl." },
      { q: "Why is the backlinks part empty?", a: "**Backlinks and search competitors** needs a DataForSEO login, which an admin has to add on the server." },
      { q: "How do I stop sharing a report?", a: "Press **Turn the link off** in the same card. The old link no longer opens." },
    ],
    related: ["business-profile-audit", "connect-google-accounts", "meta-tags"],
    keywords: ["website audit", "crawl", "technical SEO", "health score", "broken links", "Search Console", "page speed", "DataForSEO"],
  },
  {
    slug: "audit-widget",
    title: "Get leads with a free audit form",
    summary: "Put a free audit form on your own website. Visitors pick their business and get a report by email, and you get their details as a lead.",
    icon: "code",
    open: { href: "/gmb/audit-widget", label: "Open Audit widget" },
    access: { tool: "gmb_audit_widget" },
    need: [
      "Your own connected mailbox. The form cannot be switched on without one, because the reports are emailed from it.",
      "A website where you can paste code. You can also just share the link to the form.",
      "Grid credits, if you want to send full audits. One full audit uses 49 to 147 credits.",
    ],
    steps: [
      {
        title: "Make a form",
        text: "Press **New form** and give it a name that only you see. **Requests a day** and **Automatic audits a day** keep the numbers under control.",
      },
      {
        title: "Decide what happens with each request",
        text: "**Send the free report** answers with a short report and uses no grid credits. **Ask me first** lets every request wait for you. **Run automatically** makes full audits up to your daily number, and the rest wait for you.",
        shot: { name: "audit-widget-settings", alt: "The settings of an audit form with the three choices for new requests", caption: "Choose whether requests are answered by themselves or wait for you." },
      },
      {
        title: "Pick the mailbox and the emails",
        text: "Under **Send emails from**, choose your mailbox. **Send the report on its own** emails a finished report without asking you, and **Email me each request** tells you about every new lead. Make sure **Form is on** is switched on.",
      },
      {
        title: "Make it look like yours",
        text: "Fill in the **Agency name**, the **Colour** and the **Logo address**. The **Preview** shows the form with sample data as you work, and nothing is sent from it.",
        shot: { name: "audit-widget-look", alt: "The look settings of the form with the preview below them", caption: "The preview changes along with your name, colour and logo." },
      },
      {
        title: "Say where it may be used",
        text: "Type your own sites under **Your websites**, one per line and up to ten. The form then only works there. If you leave the box empty, it works on any website. Press **Create and get code**.",
      },
      {
        title: "Put it on your website",
        text: "In the **Link and code** card press **Copy code** and paste it into an HTML or embed block, for example in WordPress, Webflow, Wix or Shopify. The form sets its own height. **Copy link** gives you a link to the form for emails and messages.",
      },
      {
        title: "Handle the requests",
        text: "Every visitor shows up under **Audit requests** with their contact details, their business and what they asked for. Press **Approve** to run the full audit, **Send the free report** for the short one, or **Reject**. When a report is ready and you send them yourself, press **Send the report**.",
        shot: { name: "audit-widget-requests", alt: "The table of audit requests with people, businesses, scores and statuses", caption: "Each request is a lead, with the person, the business and the next step." },
      },
    ],
    tips: [
      "Start with **Ask me first** until you know how many requests come in and how serious they are.",
      "If the code ends up on a site where it should not be, press **New code**. The old link and code stop working at once, so paste the new code on your own site.",
      "The business from each request is also added as a client, so you can keep working on it.",
    ],
    faq: [
      { q: "Does the visitor see the report on the screen?", a: "No. They get an email that says the request arrived, and the report comes by email when it is ready." },
      { q: "Why can't I see the Approve button?", a: "Approving runs a deep audit, so you also need that tool. Ask an admin to add it for you or your team." },
      { q: "What if the grid credits run out?", a: "With automatic audits, the visitor gets the free report instead. If you approve one yourself, it waits with the status **No credits left**." },
      { q: "Is the same business audited twice?", a: "Not within seven days. A second request for it gets the report that was already made." },
    ],
    related: ["deep-audit", "connect-a-mailbox", "business-profile-audit"],
    keywords: ["lead form", "embed", "free audit", "lead magnet", "website form", "leads", "embed code"],
  },
  {
    slug: "suspension-check",
    title: "Check a profile's suspension risk",
    summary: "Compare a Google Business Profile with Google's rules. You get a risk score, a verdict for each of 19 checks, and the steps to fix or appeal.",
    icon: "shieldAlert",
    open: { href: "/gmb/suspension-check", label: "Open Suspension check" },
    access: { tool: "gmb_suspension_check" },
    need: [
      "The business name and city, or its Google Maps link or Place ID.",
      "Nothing from the owner. The check reads the public listing and changes nothing on it.",
    ],
    steps: [
      {
        title: "Find the business",
        text: "Under **Which business?** type the name and city and pick a suggestion. You can also paste a Google Maps link or a Place ID.",
        shot: { name: "suspension-check-form", alt: "The free checker with a Google Maps link in the business field", caption: "A name and city, a Google Maps link or a Place ID all work." },
      },
      {
        title: "Run the check",
        text: "Press **Check the listing** and wait 10 to 30 seconds. If Google finds several businesses, pick the right one. In the app, people with the PitchGix extension can also have it read the newest reviews.",
      },
      {
        title: "Read the risk score",
        text: "The score goes from 0 to 100, and higher is worse. Under 15 is **Low risk**, from 15 it is **Moderate risk**, from 35 **High risk**, and from 60 **Severe risk**.",
      },
      {
        title: "Go through the checks",
        text: "**Needs attention** shows only the problems, and **All** shows everything. Open a check to see Google's rule, what to do and the source it is based on.",
        shot: { name: "suspension-check-rules", alt: "The list of what the checker looks at, grouped by area", caption: "The 19 checks follow Google's own rules." },
      },
      {
        title: "Follow the plan",
        text: "If the listing is missing, hidden, restricted or marked as closed, you get a **Fix and appeal plan** at the top. Otherwise the plan is called **If this profile is ever suspended**. It lists what to fix before you appeal, the evidence Google accepts, the steps of the appeal and what not to do.",
      },
      {
        title: "Pass it on",
        text: "**Copy report** copies the result as text, and **PDF** and **Word** save it as a file. **Share** gives you a link that runs the check again for whoever opens it, so they see the listing as it is that day.",
      },
      {
        title: "Use the free public page",
        text: "The same check is on a public page at /gbp-suspension-checker, and no account is needed. Send that address to a prospect who wants to look for themselves.",
        shot: { name: "suspension-check-reasons", alt: "The part of the public page with the usual reasons for a suspension", caption: "The public page also explains the usual reasons for a suspension in plain words." },
      },
    ],
    tips: [
      "Fix the problems before you appeal. An appeal for a profile that still breaks a rule is likely to be turned down.",
      "Save the PDF or Word file if you need a record. The report is not stored, and the link runs a new check.",
      "Check a new client's profile before you change its name, address or category.",
    ],
    faq: [
      { q: "Can it tell me if a profile is suspended right now?", a: "Only partly. If the listing is gone from Google Maps, the check can notice that. If the owner is locked out but the listing is still public, it cannot be seen from outside." },
      { q: "How many checks can I run?", a: "In the app, up to 40 in 15 minutes. On the public page a visitor can run 5 in 15 minutes, and all visitors together 150 a day." },
      { q: "Does a low score mean the profile is safe?", a: "No. It means the public listing shows few of the known problems. Google decides, and some reasons cannot be seen from outside." },
    ],
    related: ["business-profile-audit", "free-tools", "browser-extension"],
    keywords: ["suspended", "reinstatement", "appeal", "Google rules", "risk score", "GBP suspension", "disabled profile"],
  },
  {
    slug: "map-rank-scan",
    title: "See your map rank across an area",
    summary: "Search Google Maps from many points around a business and see its rank at each one, next to the competitors that show up there.",
    icon: "pin",
    open: { href: "/gmb/grid-scan", label: "Open Map rank grid scan" },
    access: { tool: "gmb_grid_scan" },
    need: [
      "The business name and city, or its Google Maps link.",
      "One to five keywords.",
      "Grid credits: one for each point and keyword. The limit is monthly and shared by the whole team, and an admin sets it.",
    ],
    steps: [
      {
        title: "Pick the business and the keywords",
        text: "Press **New scan**. Type the name and city under **Business** and pick it from the list; if it does not show, paste its Google Maps link. Type each keyword and press Enter, or press **Suggest keywords** for ideas.",
      },
      {
        title: "Place the grid",
        text: "The grid starts around the business. If the business hides its address, type an area under **Centre of the grid** or click the map. Choose a **Square** or **Round** grid, or **Draw** your own area by clicking its corners.",
        shot: { name: "map-rank-scan-builder", alt: "The new scan form on top of a map with a grid of points", caption: "The form sits next to the map, so you see each change to the grid." },
      },
      {
        title: "Set the size and tidy the points",
        text: "Set the **Grid size** from 3 by 3 to 13 by 13 and the spacing in km or miles. Click a point to switch it off, or drag it to move it. Points on water and in large parks are skipped and cost nothing, unless you click them. A scan can have up to 225 points.",
      },
      {
        title: "Check the credits and start",
        text: "Under the start button you see how many credits the scan needs. A 5 by 5 grid with two keywords uses 50. Leave **When** on **Run once** and press the button to start.",
      },
      {
        title: "Wait for the results",
        text: "The map of each keyword opens as soon as that keyword is done. You can leave the page, and the scan goes on more slowly in the background. If Google asks for a break, the scan waits and continues by itself. **Stop scan** keeps the points searched so far.",
      },
      {
        title: "Read the map and the numbers",
        text: "On **Rank map**, each number is the place the business holds for someone searching from that spot. Click a number to see the top 20 there. **Avg rank** counts a point outside the top 20 as 21, **Top 3** is the share of points in the top three, and **Local voice** shows how much of the map you hold.",
        shot: { name: "map-rank-scan-heatmap", alt: "A finished scan with coloured rank numbers on the map and the figures next to it", caption: "The colours run from excellent to not in the top 20, so weak areas stand out." },
      },
      {
        title: "Compare with competitors",
        text: "**Head-to-head** lists every business Google showed. Pick one to see its map beside yours. **Insights** shows what to fix first, your weakest side and who shows up most. **AI summary** can put it in plain words if an admin has added an OpenAI key.",
        shot: { name: "map-rank-scan-head-to-head", alt: "Two rank maps side by side, one for the business and one for a competitor", caption: "Two maps side by side show where a competitor is ahead of you." },
      },
      {
        title: "Share or download",
        text: "Press **Share**, then **Create client link**, for a read-only report that opens without signing in. **PDF** saves the report, and **CSV** saves every point and every business found for use in a spreadsheet.",
      },
    ],
    tips: [
      "Scan while the business is open, because ranks change with opening hours.",
      "Start with a small grid. If the business still ranks well at the edge, use more spacing next time.",
      "The points marked as quick wins are at number 4 to 7, so they are the closest to the top 3.",
    ],
    faq: [
      { q: "Why is the start button greyed out?", a: "The scan needs more credits than are left this month, it has more than 225 points, or you are still drawing the area. The line under the button tells you if it is the credits or the points." },
      { q: "When do the credits come back?", a: "On the first day of each month. An admin can change the limit in the settings, where 0 means no limit." },
      { q: "Why do some points have no result?", a: "The scan was stopped, or Google did not answer for them. The numbers only cover the points that were measured." },
      { q: "Can I turn a client link off?", a: "Yes. The button is now called **Shared**. Press it, then **Turn off link**, and the old link no longer opens." },
    ],
    related: ["scheduled-scans", "deep-audit", "business-profile-audit"],
    keywords: ["grid scan", "heatmap", "local rank", "rank tracker", "geo grid", "Google Maps rank", "grid credits", "competitors"],
  },
  {
    slug: "scheduled-scans",
    title: "Repeat a map scan on a schedule",
    summary: "Let a map rank scan run by itself every day, week, two weeks or month, and compare the results to see if the ranks go up.",
    icon: "clock",
    open: { href: "/gmb/grid-scan", label: "Open Map rank grid scan" },
    access: { tool: "gmb_grid_scan" },
    need: [
      "A finished scan with the grid and keywords you want to repeat, or the details for a new one.",
      "Enough grid credits for every run. Each run uses as many as the first scan.",
      "Optional: your own connected mailbox, if you also want an email when a scan is finished.",
    ],
    steps: [
      {
        title: "Schedule a scan you already have",
        text: "Open a finished scan and press **Schedule**. The same business, points and keywords are used each time. The window tells you how many credits each run uses.",
        shot: { name: "scheduled-scans-window", alt: "The window for scheduling a scan, with how often, the day and the time", caption: "Pick how often the scan runs, on which day and at what time." },
      },
      {
        title: "Or schedule a new one",
        text: "When you build a new scan, set **When** to **On a schedule**. Leave **Run the first scan now** on to get a first result straight away, or switch it off to wait for the first planned day.",
      },
      {
        title: "Choose the day and time",
        text: "Pick **Daily**, **Weekly**, **2 weeks** or **Monthly**, then the day, the **Time** and the **Time zone**. A monthly scan can run on any day from the 1st to the 28th. Choose a time when the business is open, and press **Save schedule**.",
      },
      {
        title: "Get told when it is done",
        text: "You get a notification in PitchGix when a scheduled scan is finished, unless you switched off **Map scans** under **Profile and security**. Switch on **Email me when a scan is finished** to get an email too. The switch only shows if you have a mailbox connected.",
      },
      {
        title: "Manage your schedules",
        text: "Open the **Scheduled** tab to see every schedule with its next run and its last scan. **Run now** starts an extra scan, **Pause** stops the runs until you press **Resume**, and **Delete** ends the schedule for good. Finished scans are kept.",
        shot: { name: "scheduled-scans-list", alt: "The list of scheduled scans with the next run and the buttons for each one", caption: "Each schedule shows when it runs next and can be paused or deleted here." },
      },
      {
        title: "Compare over time",
        text: "Open the newest scan and find the **Compare over time** card next to the map. It lists the average rank and the top 3 share of earlier scans. Pick a date under **Compare with**, and the map shows the places won and lost at each point.",
        shot: { name: "scheduled-scans-compare", alt: "A rank map compared with an earlier scan, with the places won and lost", caption: "Choose an earlier date to see where the business moved up or down." },
      },
    ],
    tips: [
      "Weekly or monthly is enough for most clients, and it saves credits for other scans.",
      "Keep the same grid and keywords. Only points at about the same place and keywords with the same text can be compared.",
      "To repeat a scan just once, open it and press **Run this grid again**. The old scan is kept, so you can compare the two.",
    ],
    faq: [
      { q: "What happens if there are not enough credits?", a: "That run is skipped, and you get a notification. The reason also shows next to the schedule, and the next run is still planned." },
      { q: "Can I change the time or the keywords of a schedule?", a: "Not in place. Delete the schedule and make a new one. Your finished scans stay." },
      { q: "Why is there no compare card?", a: "It needs an earlier finished scan of the same business, made by the same person, with at least one of the same keywords." },
    ],
    related: ["map-rank-scan", "connect-a-mailbox", "deep-audit"],
    keywords: ["schedule", "repeat scan", "automatic scan", "rank tracking", "weekly", "monthly", "compare scans", "history"],
  },
];

export default guides;
