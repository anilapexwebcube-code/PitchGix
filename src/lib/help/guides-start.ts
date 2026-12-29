// Getting started and running the workspace: signing in, finding things, the extension and the admin pages.
import type { Guide } from "./types";

const guides: Guide[] = [
  {
    slug: "sign-in-and-security",
    title: "Sign in and keep your account safe",
    summary: "Sign in, add a second step with your phone, choose your notifications, change your password and see which devices are signed in.",
    icon: "shield",
    open: { href: "/account", label: "Open Profile and security" },
    access: "signed-in",
    need: [
      "The email and password an admin gave you. You cannot create an account yourself.",
      "A phone with an authenticator app, such as Google Authenticator, Microsoft Authenticator, Authy or 1Password.",
      "A safe place for your recovery codes, such as a password manager.",
    ],
    steps: [
      {
        title: "Sign in",
        text: "Type your **Email** and **Password**, then press **Sign in**. After five wrong passwords the account is locked for 15 minutes, so slow down if you are not sure.",
        shot: {
          name: "sign-in-and-security-sign-in",
          alt: "The sign-in page with an email address filled in and a box for the password",
          caption: "Everyone signs in here with the email and password an admin set up.",
        },
      },
      {
        title: "Open your account page",
        text: "Press the circle with your initials at the top right and choose **Profile and security**. You can change your name here. Only an admin can change the email you sign in with.",
        shot: {
          name: "sign-in-and-security-account",
          alt: "The Profile and security page with the two tabs at the top, the profile card and the notification choices",
          caption: "Your name and notifications come first. Two-step sign-in, password and devices are further down the page.",
        },
      },
      {
        title: "Choose your notifications",
        text: "In the **Notifications** card, switch off the kinds you do not want in your bell. Each change is saved at once and counts for you only. **Pause notifications** holds them back for a while and keeps your choices. Important ones, such as a mailbox that stopped working, always arrive. You see only the kinds that belong to your tools.",
      },
      {
        title: "Put your brand on client reports",
        text: "Open the **Report branding** tab and fill in your agency name, website, logo and colour, then press **Save branding**. Your client reports show them from then on, also the ones you already sent. On the same tab you can add an offer, use your own web address for client links and ask for a password on new links. The **Read the setup guide** button there explains each part. The tab only shows if your team has a tool that makes client reports.",
      },
      {
        title: "Turn on two-step sign-in",
        text: "Press **Set up two-step sign-in** and scan the QR code with your authenticator app. If you cannot scan it, type the key shown under the steps into the app. Then enter the code in **6-digit code from the app** and press **Turn on**. Your other devices are signed out when you do this.",
        shot: {
          name: "sign-in-and-security-two-step-setup",
          alt: "The two-step sign-in setup card with a QR code and a box for the 6-digit code",
          caption: "Scan the QR code, then type the code your phone shows.",
        },
      },
      {
        title: "Save your recovery codes",
        text: "You now get ten recovery codes. Each one signs you in once if you lose your phone, and they are not shown again. Press **Copy codes** or **Download .txt**, keep them somewhere safe, then press **I saved them**.",
      },
      {
        title: "Sign in with the second step",
        text: "From now on, a second page asks for a code after your password. Enter the code from the app and press **Verify**. You have five minutes, then you start again. Without your phone, type a recovery code in the same box.",
      },
      {
        title: "Change your password",
        text: "In the **Password** card, fill in **Current password**, **New password** and **Repeat new password**, then press **Change password**. Use at least 12 characters. The eye button in each box shows or hides what you typed. Your other devices are signed out, and the browser extension needs a new token.",
      },
      {
        title: "Check your devices",
        text: "**Signed-in devices** lists each browser, its IP address and when it was last active. Press **Sign out** next to one you do not know, or **Sign out all other devices** to keep only the one you are using.",
        shot: {
          name: "sign-in-and-security-devices",
          alt: "The Signed-in devices table with this device marked and a Sign out button on the others",
          caption: "The device you are using now is marked, and you can sign out any other.",
        },
      },
    ],
    tips: [
      "A phrase of a few words makes a strong password that is easy to remember. Passwords that start with a common word like \"password\" or \"welcome\" are refused.",
      "Running low on recovery codes? Enter a code from the app and press **Make new recovery codes**. The old ones stop working.",
      "If the app's code is refused, check that your phone sets its clock automatically, then try the newest code.",
    ],
    faq: [
      {
        q: "Why did I not get a notification?",
        a: "Open **Profile and security** and look at the **Notifications** card. That kind may be switched off, or **Pause notifications** may be on.",
      },
      {
        q: "I forgot my password. What now?",
        a: "Ask an admin. They can set a new password for you on the **Team** page. Change it to one of your own after you sign in.",
      },
      {
        q: "I lost my phone and my recovery codes.",
        a: "Ask an admin to reset two-step sign-in for you on the **Team** page. You then sign in with only your password and set it up again.",
      },
      {
        q: "Why was I signed out?",
        a: "You are signed out after 24 hours without use, and after 7 days in any case. It also happens when your password is changed on another device or an admin resets your account.",
      },
      {
        q: "Can I turn two-step sign-in off?",
        a: "Yes, with your password and a code from the app, using **Turn off two-step sign-in**. If your workspace requires it for everyone, it cannot be turned off.",
      },
    ],
    related: ["find-your-way", "team-and-access", "browser-extension"],
    keywords: ["login", "password", "2fa", "authenticator", "recovery codes", "locked out", "sessions", "log out", "notifications", "bell", "mute", "report branding", "logo on reports", "white label"],
  },
  {
    slug: "dashboard",
    title: "Read your dashboard",
    summary: "One page for all your tools: what is waiting for you, how things are going and what runs next.",
    icon: "dashboard",
    open: { href: "/", label: "Open the dashboard" },
    access: "signed-in",
    need: [
      "An account with at least one tool. Your team decides which tools you have.",
      "Some work in those tools. The numbers fill up as you add businesses, run audits or send emails.",
    ],
    steps: [
      {
        title: "Start at the top",
        text: "The top card greets you and says how many things are waiting. Below that are up to four buttons that start common jobs, such as **New map scan** or **New campaign**. Which ones you see depends on your tools.",
        shot: {
          name: "dashboard-overview",
          alt: "The top of the dashboard with the greeting, shortcut buttons and the Needs you card",
          caption: "The greeting, your shortcuts and everything that waits for you.",
        },
      },
      {
        title: "Clear what needs you",
        text: "The **Needs you** card lists what waits for a person: replies to answer, reviews without a reply, posts to approve, a mailbox that stopped and more. Items with a red icon are the most urgent. Press one to go straight to the page where you deal with it.",
      },
      {
        title: "Choose the time range",
        text: "Under **How it is going**, pick 7, 30 or 90 days. It starts at 30. The range changes the numbers, the chart and the counts on your tools. It does not change what needs you.",
      },
      {
        title: "Choose whose work you see",
        text: "Admins have a **Viewing** button. It switches between your own data, **All users** and one person you find by name or email, and most pages you open from the dashboard keep that choice. If you are not an admin, you always see only your own data and this button is not shown.",
        shot: {
          name: "dashboard-filters-and-numbers",
          alt: "The choice of whose data is shown, the day range and the row of key numbers",
          caption: "Pick whose data and how many days, and the numbers below follow.",
        },
      },
      {
        title: "Read the key numbers",
        text: "Up to four tiles show numbers from your tools, such as **Businesses**, **Average rating**, **Audits and scans** and **Emails sent**. A percentage beside a number compares it with the same number of days before. Press a tile to open the page behind it.",
      },
      {
        title: "See the work and what comes next",
        text: "**Work per day** is a chart of everything done in the range you picked. **Coming up** shows the next planned posts, scheduled map scans and review request emails, soonest first. If little is planned, it suggests something to set up. If none of your tools plan ahead, you see your latest work there instead.",
        shot: {
          name: "dashboard-work-and-coming-up",
          alt: "The Work per day chart beside the Coming up list",
          caption: "What was done each day, next to what runs on its own next.",
        },
      },
      {
        title: "Open a business or a tool",
        text: "The businesses worked on last are listed with their rating, map score and profile audit score. Further down, **Your tools** has a card for every tool you can use, with a short line about where it stands.",
      },
    ],
    tips: [
      "Begin the day with the **Needs you** card. When nothing is left it says **You are all caught up.**",
      "Admins can use the **Who did what** card to see how much each person did in the range. Press a name for that person's activity.",
      "Email results have a page of their own. Open **Sales dashboard** in the Sales Engagement menu for those.",
    ],
    faq: [
      {
        q: "Why does my colleague see other cards than I do?",
        a: "The page is built from the tools each person has. The number tiles, buttons and cards for tools you do not have are left out.",
      },
      {
        q: "Why is a tile showing nothing or zero?",
        a: "There is no work of that kind in the range yet. Try 90 days, or open the tool and start something.",
      },
      {
        q: "Which time zone do the times use?",
        a: "The workspace time zone, which an admin sets in **Settings**. The **Coming up** card names it.",
      },
    ],
    related: ["find-your-way", "sales-dashboard", "activity-log"],
    keywords: ["home", "overview", "start page", "to do", "numbers", "statistics", "today"],
  },
  {
    slug: "find-your-way",
    title: "Find your way around",
    summary: "Learn the side menu, the contact search, the notifications bell and the buttons at the top of every page.",
    icon: "menu",
    open: { href: "/", label: "Open the dashboard" },
    access: "signed-in",
    need: [
      "An account you can sign in to.",
      "A team with at least one tool. Without one, you see a page that tells you to ask an admin.",
    ],
    steps: [
      {
        title: "Use the main menu",
        text: "The menu on the left starts with **Dashboard**. Below it are **Sales Engagement** for email outreach and **GMB Tools** for Google business profiles. You only see the menus and pages your team has. Admins also get **Activity**, **Team**, **Appearance** and **Settings**.",
        shot: {
          name: "find-your-way-main-menu",
          alt: "The main side menu with Dashboard, Sales Engagement, GMB Tools and the admin pages",
          caption: "The main menu shows only what you can open.",
        },
      },
      {
        title: "Go into a menu and back",
        text: "Press **Sales Engagement** or **GMB Tools** to open its first page and list all its pages, sorted under headings. To get back to the main menu, press the menu's name at the top of the list. This does not leave the page you are on.",
        shot: {
          name: "find-your-way-gmb-menu",
          alt: "The GMB Tools menu open, with its pages under headings and its name at the top",
          caption: "Press the name at the top to go back to the main menu.",
        },
      },
      {
        title: "Search your contacts",
        text: "If you have Sales Engagement, a search box sits at the top of every page. Type an email, name or website and press Enter to see the matches in **Contacts**. Press Ctrl and K together (Command and K on a Mac) to jump to the box.",
      },
      {
        title: "Check the bell",
        text: "The bell shows how many notifications you have not read, such as new replies, a mailbox that stopped or a finished scan. Press it, then press a notification to open the page it is about. **Mark all as read** clears the number, and **Clear read** removes the ones you have read.",
        shot: {
          name: "find-your-way-notifications",
          alt: "The notifications list open under the bell, with unread items marked by a dot",
          caption: "Unread notifications have a dot. Press one to go to its page.",
        },
      },
      {
        title: "Open your account menu",
        text: "Press the circle with your initials for **Profile and security** and **Sign out**. Admins also find **Workspace settings** and **Team** here. **Appearance** is there when you may pick a theme.",
      },
      {
        title: "Switch to dark mode or refresh",
        text: "The moon or sun button at the top switches between light and dark mode. **Refresh** loads the newest data on the page without reloading everything, and then shows the time of the update.",
      },
      {
        title: "Make the menu smaller",
        text: "Press **Collapse** at the bottom of the menu to shrink it to icons. Rest the pointer on an icon to read its name. Press the same button again to bring the names back. This browser remembers your choice.",
      },
      {
        title: "Use it on a phone",
        text: "On a small screen the menu is hidden. Press the button with three lines at the top left to slide it in, and tap beside it to close it. The dark mode switch moves into this menu as **Light or dark mode**.",
      },
    ],
    tips: [
      "A dot or number on **Inbox** or its menu means that people have replied and wait for an answer.",
      "Hold Ctrl (Command on a Mac) while you press a menu item to open it in a new tab.",
      "These guides are always one press away: **Help and guides** is near the bottom of the menu.",
      "An admin can rename menu items, so a name in your menu may differ from the one in these guides.",
    ],
    faq: [
      {
        q: "Why can't I see a tool my colleague has?",
        a: "Tools are given to teams. Ask an admin to turn the tool on for your team, or to move you to another one. It appears the next time you load a page.",
      },
      {
        q: "It says my account has no tools yet. What do I do?",
        a: "You are not in a team, or your team has no tools turned on. Ask an admin to fix this on the **Team** page.",
      },
      {
        q: "What does \"Engine live\" at the top mean?",
        a: "People with Sales Engagement see it on wider screens. **Engine live** means emails are being sent and inboxes checked. **Engine not running** means nothing has run in the last 10 minutes, so tell an admin.",
      },
    ],
    related: ["dashboard", "sign-in-and-security", "appearance"],
    keywords: ["menu", "navigation", "sidebar", "search", "notifications", "dark mode", "phone", "shortcut"],
  },
  {
    slug: "browser-extension",
    title: "Install the browser extension",
    summary: "Add PitchGix to your browser to check businesses on Google Maps, fill in audits and find replies on any site.",
    icon: "puzzle",
    open: { href: "/extension", label: "Open Browser extension" },
    access: { any: ["outreach", "gmb_audit"] },
    need: [
      "Chrome, Edge, Brave or another browser built on Chromium, on a computer.",
      "Sales Engagement or the Business Profile audit in your team. The first gives you the reply finder, the second the audit features.",
      "About five minutes, and a folder on your computer that you will not delete.",
    ],
    steps: [
      {
        title: "Download it",
        text: "Open **Browser extension** in the main menu and press **Download the extension (zip)**. Unzip it into a folder you will keep, because the browser runs it from there.",
        shot: {
          name: "browser-extension-page",
          alt: "The Browser extension page with the install steps on the left and the connect steps on the right",
          caption: "Install it on the left, connect it on the right.",
        },
      },
      {
        title: "Add it to your browser",
        text: "Type chrome://extensions in the address bar and turn on **Developer mode** at the top right. Press **Load unpacked** and choose the unzipped **pitchgix-extension** folder. Then pin PitchGix from the puzzle icon in the toolbar.",
      },
      {
        title: "Check that it is found",
        text: "Go back to the page in PitchGix and refresh it. A green message that starts with **Installed in this browser** means it worked. An amber message tells you if it was not found or if a newer version is out.",
      },
      {
        title: "Create a token",
        text: "A token is a key that lets the extension work as you. Give it a name you will recognise, press **Create token**, then **Copy**. It is shown only once. Never share it.",
        shot: {
          name: "browser-extension-tokens",
          alt: "The token form and the Your tokens table with names and last used dates",
          caption: "Name each token after the computer it is for, so you know which one to revoke.",
        },
      },
      {
        title: "Connect it",
        text: "Click the extension's icon and open **Settings**. Check the **App address** against the one shown on the page, paste the token into **Access token** and press **Save**. It says who you are connected as when it works.",
      },
      {
        title: "Look at a business on Google Maps",
        text: "Open a business on Google Maps and a PitchGix panel appears on the right. **Profile** scores the listing, **Rank grid** checks its position from points around it, and **Competitor gap** compares it with the top 10. With the Business Profile audit in your team, **Send to PitchGix** adds it to your audit clients.",
      },
      {
        title: "Fill in an audit",
        text: "While you run a Business Profile audit, press **Fetch with extension**. A small Google Maps window opens, reads the listing and its reviews, and closes by itself. Sign in to Google in the same browser first, because Google shows all reviews only to people who are signed in.",
      },
      {
        title: "Find a reply on any site",
        text: "With Sales Engagement, select a client's message on a page such as WhatsApp Web or LinkedIn, right-click it and choose **Find a reply in PitchGix**. You can also click the icon, paste the message and press **Find the best reply**. You get your best saved replies and, when AI is on, a fresh draft to copy.",
      },
    ],
    tips: [
      "The Google Maps panel works without a token. You need one to send data to PitchGix and to find replies.",
      "Do not want the panel on Google Maps? Click the extension's icon and switch **Google Maps tools** off.",
      "To update, replace the files in the folder with the new download, press the reload icon on the extension, then refresh your PitchGix and Google Maps tabs.",
      "Large rank grids search Google many times. If Google pauses you, wait a few minutes or choose a longer pause in the extension's settings.",
    ],
    faq: [
      {
        q: "Why does it say the token is not valid?",
        a: "It was revoked, your password was changed or reset, or your team no longer has the tool. If your workspace requires two-step sign-in, turn that on first. Then create a new token and save it in the extension.",
      },
      {
        q: "I lost a computer with the extension on it.",
        a: "Find its token under **Your tokens** and press **Revoke**. The extension on that computer stops working with your account at once.",
      },
      {
        q: "Can I use it on more than one computer?",
        a: "Yes. Make a token for each one. You can have five at a time, so revoke those you no longer use.",
      },
      {
        q: "Is it in the Chrome Web Store?",
        a: "No. That is why you add it by hand, and why your browser may show a notice about developer mode extensions.",
      },
    ],
    related: ["ask-reply-desk", "business-profile-audit", "sign-in-and-security"],
    keywords: ["chrome", "edge", "plugin", "add-on", "token", "google maps", "whatsapp", "linkedin"],
  },
  {
    slug: "team-and-access",
    title: "Manage your team and their tools",
    summary: "Add people, decide which tools each team gets, and help someone who is locked out.",
    icon: "team",
    open: { href: "/team", label: "Open Team" },
    access: "admin",
    need: [
      "An admin account. Everyone else sees only a link to their own account here.",
      "The name and email address of each person you want to add.",
      "An idea of who needs which tools, for example one team for sales and one for Google profiles.",
    ],
    steps: [
      {
        title: "Create a team",
        text: "Under **Teams and tool access**, open **Create a team**. Fill in the **Team name**, tick the tools its members need and press **Create team**. Do this first, because members get their tools from their team.",
        shot: {
          name: "team-and-access-tools",
          alt: "A team opened to show its name and the list of tools with tick boxes",
          caption: "Tick the tools this team may use. Each has a short description.",
        },
      },
      {
        title: "Add a person",
        text: "In **Add a team member**, enter the name, email, role and team. Set a **Temporary password** of at least 12 characters and press **Add member**. A person with the member role needs a team.",
      },
      {
        title: "Give them their password",
        text: "PitchGix does not send an email. Share the address and the password with the person privately. They can change the password on their account page after they sign in.",
      },
      {
        title: "Change what a team can use",
        text: "Open the team in the list, tick or untick tools and press **Save team**. Its members see the change the next time they load a page.",
      },
      {
        title: "Move someone or change their role",
        text: "In the **Members** table, pick another team next to the person and press **Save**. Use **Make admin** or **Make member** to change the role. Admins see every tool and everyone's data, and they can change settings, so keep that group small.",
        shot: {
          name: "team-and-access-members",
          alt: "The Members table with role, team, status, two-step sign-in and action buttons",
          caption: "Role, team, status and two-step sign-in for each person, with the actions beside them.",
        },
      },
      {
        title: "Help someone who cannot sign in",
        text: "For a forgotten password, open **Set a new password**, type one and press **Set**. For a lost phone, press **Reset 2FA**, but call the person first to be sure it is really them. Both sign them out everywhere and stop their browser extension.",
      },
      {
        title: "Turn an account off",
        text: "Press **Disable** when someone leaves. They are signed out at once and cannot sign in, and their work stays in PitchGix. **Enable** lets them back in.",
      },
      {
        title: "Check the audit log",
        text: "The **Audit log** at the bottom shows the last 50 recorded events, such as sign-ins, failed sign-ins and changes to accounts. Failed ones are red.",
      },
    ],
    tips: [
      "The **Two-step** column shows who has not set up two-step sign-in. You can require it for everyone in **Settings**.",
      "Change your own password on your account page, not here. Setting it here signs you out as well.",
      "Teams decide which tools people have. They do not share contacts, campaigns or businesses: each member still sees only their own.",
    ],
    faq: [
      {
        q: "Can I delete a person?",
        a: "No, you can only disable them. That way their work and history are kept.",
      },
      {
        q: "Why can't I delete a team?",
        a: "It still has people in it. Move them to another team first, then press **Delete team**.",
      },
      {
        q: "Why can't I change my own role?",
        a: "You cannot change your own role or turn off your own account. Another admin has to do it. There must always be at least one active admin.",
      },
    ],
    related: ["sign-in-and-security", "activity-log", "workspace-settings"],
    keywords: ["users", "members", "permissions", "roles", "invite", "add user", "reset password", "remove user"],
  },
  {
    slug: "workspace-settings",
    title: "Set up your workspace",
    summary: "Go through the Settings page card by card, and see what each optional key switches on.",
    icon: "settings",
    open: { href: "/settings", label: "Open Settings" },
    access: "admin",
    need: [
      "An admin account.",
      "Your company name and postal address, for the footer of your emails.",
      "Optional: an OpenAI API key for the AI features.",
      "Optional: access to Google Cloud or the Azure portal, to connect mailboxes and Google data by signing in.",
    ],
    steps: [
      {
        title: "Check the sending engine",
        text: "The **Sending engine** card shows when PitchGix last sent emails and checked inboxes. Green is good. If there was no run in the last 10 minutes, nothing goes out. Ask the person who hosts PitchGix to check the scheduled call described on the card.",
        shot: {
          name: "workspace-settings-engine",
          alt: "The top of the Settings page with the Sending engine and Security cards",
          caption: "The first card tells you whether emails are going out.",
        },
      },
      {
        title: "Decide on two-step sign-in",
        text: "Tick **Require two-step sign-in for everyone** and press **Save**. People without it are sent to set it up before they can continue. You must have it on for your own account first.",
      },
      {
        title: "Fill in the general details",
        text: "Set the **App name** and the **Default timezone**, which is used for new mailboxes and for the days on the dashboard. Add your company name and postal address too. They go in the footer of campaign emails, and US rules ask for a valid address.",
      },
      {
        title: "Set tracking and unsubscribing",
        text: "In **Tracking & unsubscribe** you choose whether new campaigns track opens and link clicks, and how people unsubscribe. Tracking and unsubscribe links need a public web address. Without one, people unsubscribe by replying. **Inbox check every (minutes)** sets how often mailboxes are read.",
      },
      {
        title: "Connect Google and Microsoft",
        text: "Follow the steps in the **Google OAuth app** card to let people sign in with Gmail mailboxes. The same details are used to connect Google business accounts, and Search Console and Analytics in Site audit. Business accounts also need Google's approval. The **Microsoft OAuth app** card does the same for Microsoft mailboxes only.",
      },
      {
        title: "Turn on AI",
        text: "Under **AI replies**, paste an **OpenAI API key** and press **Check & save**. This one key switches on AI across PitchGix: help in the inbox and Reply Desk, review replies and the autopilot, Google posts, meta tags and map scan summaries. OpenAI bills you for the use, and the card shows an estimate for this month.",
        shot: {
          name: "workspace-settings-ai",
          alt: "The AI replies card with the key box, the AI on badge and this month's usage",
          caption: "One OpenAI key turns on every AI feature. The month's use is on the right.",
        },
      },
      {
        title: "Set the map scan limit",
        text: "**Map rank grid scan** has one monthly limit for the whole team. One credit is one point searched for one keyword, so a 5 by 5 grid with two keywords uses 50. Enter a number and press **Save limit**, or use 0 for no limit.",
      },
      {
        title: "Add a Google key for speed tests",
        text: "The last card takes a free **Google API key**. Speed tests in the Business Profile audit and Site audit work without it, but Google then allows only a small shared number. Paste your key and press **Save key**.",
      },
    ],
    tips: [
      "Every card is saved on its own. Press the button on a card before you go on to the next.",
      "Saved keys and secrets are encrypted and never shown again. Leave a **Client secret** box empty to keep the one you have.",
      "Tracking choices here are only the starting point for new campaigns. Each campaign can still have its own.",
    ],
    faq: [
      {
        q: "What still works without an OpenAI key?",
        a: "Most of PitchGix. Reply Desk still finds saved replies by matching words, but there are no drafts, no review autopilot and no meta tags.",
      },
      {
        q: "What happens if I remove the OpenAI key?",
        a: "AI stops for the whole team right away. It comes back when an admin adds a key again.",
      },
      {
        q: "When do the map scan credits start again?",
        a: "On the 1st of each month.",
      },
      {
        q: "Can other people open this page?",
        a: "They can open the address, but they only see a message that an admin is needed.",
      },
    ],
    related: ["team-and-access", "connect-a-mailbox", "connect-google-accounts"],
    keywords: ["configuration", "openai", "api key", "oauth", "tracking domain", "unsubscribe", "timezone", "credits"],
  },
  {
    slug: "appearance",
    title: "Change the look of PitchGix",
    summary: "Design three themes, put your own name and logo on the platform, and rename the menu. People can pick the theme they like.",
    icon: "palette",
    open: { href: "/appearance", label: "Open Appearance" },
    access: "admin",
    need: [
      "An admin account to change themes, the name, the logo or the menu. Others can only pick a theme, if an admin allows it.",
      "Optional: your logo as a PNG, JPG or WebP file of up to 800 KB. A square picture looks best.",
      "Optional: your brand colour as a code, such as #1a73e8.",
    ],
    steps: [
      {
        title: "Pick a theme for yourself",
        text: "Under **Your theme**, press one of the three cards. It changes at once and only for you, on every device you sign in on. This is the part that people who are not admins see too.",
        shot: {
          name: "appearance-your-theme",
          alt: "The Your theme card with three theme previews, one of them selected",
          caption: "Three themes to choose from. Your choice changes nothing for others.",
        },
      },
      {
        title: "Choose a theme to design",
        text: "In **Design the themes**, press the theme you want to change. You can give it a new **Theme name**. The preview shows every change, in light or dark, and nobody else sees anything until you save.",
        shot: {
          name: "appearance-designer",
          alt: "The theme designer with a live preview on the left and the settings on the right",
          caption: "Change a setting on the right or below, and watch the preview.",
        },
      },
      {
        title: "Set colours, font and size",
        text: "Pick an **Accent** colour from the row or type your own. **Style**, **Grey tint** and **Corners** set the feel, and **Font**, **Text size** and **Spacing** set how it reads. Shades are adjusted so that text stays easy to read.",
      },
      {
        title: "Colour the side menu",
        text: "Under **Side menu**, choose **Light**, **Dark** or **Accent**. For full control, set your own colours for **Background**, **Text and icons** and **Selected item**. Leave a box empty to let PitchGix choose.",
      },
      {
        title: "Decide what everyone gets",
        text: "Press **Default theme** to make the theme you are designing the one that people start with. The sign-in page and client reports always use it. Untick **People may pick a theme** if everyone should have the same look. Then press **Save themes**.",
      },
      {
        title: "Add your name and logo",
        text: "In **Name, logo and menu**, type the **Platform name**. It shows in the side menu, on the sign-in page and in browser tabs. Press **Upload a logo** and pick your file. The logo is saved right away, and the name when you press **Save names**.",
      },
      {
        title: "Rename menu items",
        text: "Open a group such as **Menus** or **Category headings** and type a new name of up to 28 characters. An empty box keeps the usual name. Press **Save names** when you are done.",
        shot: {
          name: "appearance-names",
          alt: "The Name, logo and menu card with one group of menu names opened",
          caption: "Type your own word next to any menu item. The tools work the same.",
        },
      },
    ],
    tips: [
      "**Undo changes** goes back to what was last saved. The button that starts with **Back to the original** resets the theme you are designing.",
      "Check each theme in both light and dark before you save. People can switch between the two in every theme.",
      "Tell your team when you rename a menu item. These guides use the usual names.",
    ],
    faq: [
      {
        q: "I am not an admin. What can I change?",
        a: "You can pick one of the three themes when an admin allows it. You can always switch between light and dark mode.",
      },
      {
        q: "When do others see my changes?",
        a: "From the next page they open after you save.",
      },
      {
        q: "Is the platform name the same as the app name in Settings?",
        a: "Yes. It is one name that you can change in either place.",
      },
      {
        q: "How do I get the PitchGix logo back?",
        a: "Press **Remove** next to your logo.",
      },
    ],
    related: ["find-your-way", "workspace-settings"],
    keywords: ["theme", "colours", "branding", "logo", "white label", "font", "dark mode", "rename menu"],
  },
  {
    slug: "activity-log",
    title: "See who did what",
    summary: "Look up what every person added, ran and sent, and how much each of them has now.",
    icon: "clock",
    open: { href: "/activity", label: "Open Activity" },
    access: "admin",
    need: [
      "An admin account. Only admins can use this page.",
      "Some work by your team. The page fills by itself as people use the tools.",
    ],
    steps: [
      {
        title: "Open the page",
        text: "Choose **Activity** in the main menu. It lists what every person added and generated.",
      },
      {
        title: "Compare people",
        text: "Press **What each user has** at the top to open the **Users** page. It has a row per person with totals, such as businesses, audits, contacts and campaigns. You can search it and filter by role, team and status.",
      },
      {
        title: "Open someone's list",
        text: "Press a name on the **Users** page to see everything that person has. The number tiles there open the matching list, already narrowed to that person.",
      },
      {
        title: "Read the log",
        text: "**Who did what** lists each action with the newest first: who did it, what it was and when. If the business, campaign or report still exists, its name is often a link that opens it.",
        shot: {
          name: "activity-log-list",
          alt: "The Who did what list with the kind and user filters above it",
          caption: "Filter by the kind of work and by person.",
        },
      },
      {
        title: "Narrow it down",
        text: "Choose a kind of work, such as **Businesses**, **Audits and scans** or **Outreach**, or go back to **Everything**. When more than one person has entries, you can also pick a person. Both filters work together.",
      },
      {
        title: "Go further back",
        text: "Each page holds 50 entries. Use **Next** and **Previous** at the bottom to move through older ones.",
      },
    ],
    tips: [
      "The **Who did what** card on the dashboard gives a quick count per person for the last 7, 30 or 90 days.",
      "For tools that keep no result, such as the meta tag generator, the log is the only record of a run. It holds who ran it and for which page or business, not the text itself.",
    ],
    faq: [
      {
        q: "Where do I see sign-ins and changes to settings?",
        a: "In the **Audit log** on the **Team** page. This page only covers work done in the tools.",
      },
      {
        q: "Can my team see this page?",
        a: "No, only admins can. Other people see their own latest work on their dashboard.",
      },
      {
        q: "Why is a name in the log missing or not a link?",
        a: "The item was deleted, or that kind of entry has no page of its own.",
      },
    ],
    related: ["team-and-access", "dashboard"],
    keywords: ["history", "log", "audit trail", "users", "who changed", "usage", "report"],
  },
];

export default guides;
