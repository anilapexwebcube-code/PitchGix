import type { Metadata } from "next";
import { publicMeta } from "@/lib/public-meta";
import Link from "next/link";
import { ADDRESS } from "../company";

export const metadata: Metadata = publicMeta({ title: "Privacy Policy", path: "/privacy", description: "How PitchGix handles your data: connected mailboxes, Google data, Search Console, the free tools and analytics." });

const H = ({ children }: { children: React.ReactNode }) => <h2 className="mt-8 text-xl font-semibold text-slate-900">{children}</h2>;

export default function PrivacyPage() {
  return (
    <article className="max-w-3xl space-y-4 leading-relaxed">
      <h1 className="text-3xl font-semibold text-slate-900">Privacy Policy</h1>
      <p className="text-sm text-slate-500">Last updated: 31 December 2026</p>
      <p>
        This policy explains what data PitchGix (&quot;we&quot;) handles when a workspace uses the PitchGix outreach application at pitchgix.vercel.app,
        and in particular how it accesses, uses, stores and shares Google user data.
      </p>

      <H>Who uses PitchGix</H>
      <p>
        PitchGix is used by members of an invited workspace to send outreach emails. Workspace members sign in with an email address and password.
        Contacts who receive emails do not have accounts.
      </p>

      <H>Google user data we access</H>
      <p>When a workspace member connects a Gmail or Google Workspace mailbox, PitchGix requests these permissions, and only these:</p>
      <ul className="list-disc space-y-2 pl-6">
        <li><b>Send email on your behalf</b> (<code>gmail.send</code>): to deliver the emails, replies and follow-ups that the member writes and schedules in PitchGix.</li>
        <li>
          <b>Read your email</b> (<code>gmail.readonly</code>): to show the member their own mail in the PitchGix inbox, old and new, with drafts, sent mail, spam, trash and labels,
          and to find replies, auto-replies, unsubscribe requests and bounces to emails PitchGix sent, so the sequence stops for people who replied and invalid addresses are not emailed again.
        </li>
        <li>
          <b>Sort your email</b> (<code>gmail.modify</code>): to do in Gmail what the member does in PitchGix: mark as read, star, archive, move to spam or trash, and add, rename or remove labels.
          PitchGix does not use it to delete email for good.
        </li>
      </ul>
      <p>
        Outlook and Microsoft 365 mailboxes (<code>Mail.Send</code>, <code>Mail.ReadWrite</code>, <code>User.Read</code>) and mailboxes connected with SMTP and IMAP are used for the same purposes,
        and what this policy says about stored mail holds for them too.
      </p>
      <p>We also store the email address of the connected mailbox so the member can see which mailbox sends each campaign.</p>
      <p>Rank alerts, Site audit and Birdeye view use a separate connection, which a member makes only for those tools. It can read, never change:</p>
      <ul className="list-disc space-y-2 pl-6">
        <li><b>View Search Console data</b> (<code>webmasters.readonly</code>): the websites in the account, and the searches, pages, clicks, views and positions Google reports for the ones the member picks.</li>
        <li><b>View Google Analytics data</b> (<code>analytics.readonly</code>): visitor numbers of a property the member picks for a site audit. Rank alerts does not use it.</li>
        <li><b>Your email address</b>: to show which Google account is connected.</li>
      </ul>

      <H>What we store</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>OAuth tokens for connected mailboxes and Google accounts, encrypted at rest with AES-256-GCM.</li>
        <li>The emails PitchGix sent: recipient, subject, body and send status.</li>
        <li>
          For all mail of a mailbox whose mail is shown in the PitchGix inbox: sender, recipients, subject, the one-line preview, date, labels and folder, and whether it has files.
          The full text of an email is stored when the member first opens it. Its attachments stay in the mailbox and are read from there when needed.
        </li>
        <li>For replies, auto-replies, unsubscribe requests and bounces to emails PitchGix sent: sender address and name, subject, a short text snippet, the text of a reply, date, and which campaign and contact it belongs to.</li>
        <li>Drafts, scheduled emails and the files attached to them. The content of a sent file is removed after 30 days.</li>
        <li>Contacts imported by the workspace, campaigns, templates, and open, click and unsubscribe events.</li>
        <li>When you use the Contact Us form, we store your name, email address, enquiry type, subject, message and submission time so the PitchGix team can review your request.</li>
      </ul>
      <p>Data is stored in a PostgreSQL database hosted by Supabase (Mumbai region); the application runs on Vercel.</p>

      <H>Who can see your mail</H>
      <p>
        The mail of a connected mailbox is shown only to the member who connected it. Workspace admins cannot see it in PitchGix. The exception is outreach:
        emails sent to a workspace&apos;s contacts and the replies to them can be seen by that member and the workspace admins.
      </p>
      <p>
        The member can switch off &quot;all mail&quot; on the page of the mailbox at any time. PitchGix then deletes the mail it stored for the inbox. Nothing changes in the mailbox itself.
      </p>

      <H>AI help with emails</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>When a workspace has AI switched on and a member opens a conversation with a contact who replied, or asks for a draft answer, the recent emails of that conversation, the contact&apos;s name, email address and website, and the details of the deal are sent to OpenAI to sum up the reply and suggest an answer.</li>
        <li>When a member asks the AI to write or improve an email, the text and subject of that email, the sender&apos;s name and what the member asked for are sent. In Get Replies, the message the member types or pastes is sent, and PitchGix keeps it with the answer.</li>
        <li>OpenAI is asked not to store any of this (<code>store: false</code>), and it is not used to train models. PitchGix does not send other mail in the inbox to OpenAI.</li>
      </ul>

      <H>How we use and share it</H>
      <p>
        Google user data is used only to provide the features described above to the workspace that connected the account. We do not sell it, do not use it
        for advertising, and do not use it to train AI or machine-learning models. We do not share it with third parties, except the hosting providers that run the
        service, OpenAI for the AI help described above, and what a member sends out with a feature named on this page.
        People do not read your email, except with your permission for a specific message, when needed for security or to comply with law.
      </p>
      <p>
        PitchGix&apos;s use and transfer of information received from Google APIs to any other app will adhere to the{" "}
        <a className="text-brand-600 underline" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>,
        including the Limited Use requirements.
      </p>

      <H>Tracking in outreach emails</H>
      <p>
        When enabled, outreach emails may contain an open pixel and tracked links, and every email contains an unsubscribe option. Unsubscribed addresses are kept
        on a do-not-contact list so they are never emailed again.
      </p>

      <H>Analytics on our public pages</H>
      <p>
        Our home page, free tools and these policy pages use Google Analytics (through Google Tag Manager) to count visits and see which pages are
        used. Google sets cookies for this and receives the page address and basic device and browser details. The signed-in app, client report
        links and email links do not load it.
      </p>

      <H>Free GMB tools</H>
      <p>
        The AI review reply writer, the Google review link and QR code generator and the meta tag writer can be used without an account. What you type there
        is used to answer that one request and is not stored:
      </p>
      <ul className="list-disc space-y-2 pl-6">
        <li>Review text, business details and web page text are sent to OpenAI to write the reply or the tags. OpenAI is asked not to store them (<code>store: false</code>), and they are not used to train models.</li>
        <li>Business names, Google Maps links and Place IDs are sent to Google (Places API and Google Maps) to find the business, its reviews and its review link. Reviews from Google are shown, not stored.</li>
        <li>The web page you enter is fetched from our server to read its title, description and text.</li>
        <li>If you use these tools or the suspension check while signed in to PitchGix, we record that you ran the tool, when, and for which business or page, so your workspace admin can see who did what. The review text, the reply and the tags are not recorded.</li>
        <li>To keep the tools fair to everyone, we count requests per network address. The address is stored only as a keyed hash and deleted within a day.</li>
      </ul>

      <H>Reviews inbox</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>For a business a signed-in user adds to Reviews, PitchGix stores its public Google reviews: the reviewer&apos;s display name and picture link, stars, text, date and the owner&apos;s reply. An earlier version of an edited review and a copy of a deleted one are kept with it.</li>
        <li>They come from the Google Business Profile the user connected, or from Google Maps through the PitchGix extension in the user&apos;s own browser. Only that user and the workspace admins can see them.</li>
        <li>When a reply or a post is written with AI, the review and the business&apos;s name, city and search terms are sent to OpenAI (<code>store: false</code>).</li>
        <li>PitchGix posts on Google only what a user approved, or what the autopilot they switched on is allowed to answer.</li>
      </ul>

      <H>Get reviews</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>A business can ask its own customers for a Google review through PitchGix. For that, a signed-in user adds the customer&apos;s name, email, phone and job date by hand, from a file, or from another tool they connect. Only that user and the workspace admins can see them.</li>
        <li>A customer gets at most one request a month from a business and one reminder to it. Every email says how to unsubscribe, and people who unsubscribe are not emailed again.</li>
        <li>PitchGix compares the names of people who were asked with the names on new Google reviews to show which reviews likely came from a request.</li>
        <li>A private note left on a review request page is stored for the business that shared the page and emailed to it. It is not published.</li>
      </ul>

      <H>Rank alerts and website reports</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>For a website a signed-in user follows in Rank alerts, PitchGix stores the keywords the user picked, their daily Google position, views, clicks and page for up to 16 months back, summaries of the website&apos;s searches and pages, and the notes the user writes. Only that user and the workspace admins can see them in the app.</li>
        <li>Alerts and weekly summaries go by email from the user&apos;s own mailbox, and to Slack only if the user adds a Slack channel. They contain the website, keywords, positions, and clicks and views. The Slack address is stored encrypted.</li>
        <li>A user can switch on a private client link to a website&apos;s report. Whoever has the link can see the report and download it, until the user turns the link off.</li>
        <li>A site audit stores the Search Console and Analytics numbers it read in its report. If a user asks a site audit whether ChatGPT names the business, up to ten of the website&apos;s searches from Search Console are sent to OpenAI for that check (<code>store: false</code>).</li>
      </ul>

      <H>Your branding on client reports</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>A signed-in user can add an agency name, website, logo, colour and an offer with a price, booking link and contact line under Report branding in their profile. PitchGix stores them and shows them on the reports of that user. Of a logo, uploaded or read from a web address, we keep only a small copy we draw ourselves, not the file.</li>
        <li>Whoever has the link to a report, or a PDF or Word file of it, can see them.</li>
        <li>The user can change or remove them at any time. Reports opened or downloaded after that no longer show them. Files saved before stay as they are.</li>
        <li>A client link can have a password and a last day. We store the password only as a hash; a new one is also kept encrypted until its owner has looked at it once. After the right password we set one cookie in the client&apos;s browser that opens that report for 7 days. It is needed for this and used for nothing else.</li>
        <li>To stop people from guessing a password, we count wrong tries per network address. The address is stored only as a hash.</li>
        <li>A user can have client links open on a domain of their own. PitchGix stores the name of the domain, looks up its public DNS record and adds the name to our hosting provider so that it gets a security certificate.</li>
        <li>A user can email a report link to a client. It goes from the user&apos;s own mailbox to the address they type, says when the report has a password and never contains it. The email is kept in that mailbox like any other the user sends, so it can also show in the user&apos;s PitchGix inbox.</li>
      </ul>

      <H>Posts calendar</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>PitchGix stores the Google posts a signed-in user writes or plans for a business, their pictures, and the photos the user adds or copies from the connected Google profile. Only that user and the workspace admins can see them in the app. A picture has a public address that cannot be guessed, because Google has to fetch it.</li>
        <li>When AI writes a post, suggests topics or makes a picture, the business&apos;s name, city and search terms, the topic, the words of recent posts and the readable text of the page being linked are sent to OpenAI. For a connected profile, topic ideas also use its services and the searches Google reports.</li>
        <li>A user can send a client a private link to approve a month of posts. Whoever has the link can see those posts and answer. It ends after 45 days, or when the user turns it off. PitchGix stores the answers, and the client&apos;s email address when the link is emailed.</li>
        <li>Posts go on Google only at the time a user planned, from a plan a user switched on, or when a user presses Publish.</li>
      </ul>

      <H>Payments for credits</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>When a workspace takes payments for credits, they are paid on a page of Stripe, our payment provider. The card number is typed there; PitchGix never sees or stores it.</li>
        <li>Stripe receives the buyer&apos;s email address, what is bought and the price. When someone pays for a monthly or yearly package, or saves a card, Stripe also receives their name, and keeps the card to charge it for renewals and automatic top-ups. Stripe handles this data under its own <a className="text-brand-600 underline" href="https://stripe.com/privacy" target="_blank" rel="noreferrer">privacy policy</a>.</li>
        <li>PitchGix stores who bought which credits or package, when, the price, the promo code, refunds, and Stripe&apos;s reference and receipt address for the payment. Of a saved card it stores the brand, the last four digits, the expiry date and Stripe&apos;s references for it.</li>
        <li>If a user is disabled, their saved card is removed in PitchGix and at Stripe.</li>
        <li>Users see only their own credits, payments, saved card and use, not those of others in their team. The workspace admins see these of every user, and what the credits were used for.</li>
      </ul>

      <H>Retention and deletion</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>Removing the saved card in PitchGix also removes it at Stripe. Records of payments are kept when a user is deleted, without the link to that user.</li>
        <li>Deleting a mailbox in PitchGix deletes its stored tokens, the mail stored for the inbox, and the replies and bounces recorded for it.</li>
        <li>You can also remove PitchGix&apos;s access at any time at <a className="text-brand-600 underline" href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>.</li>
        <li>Deleting a website from Rank alerts deletes its keywords, positions, notes, alerts and client link. Deleting a user deletes the Google accounts and Slack channels they connected.</li>
        <li>Removing a business deletes its saved reviews, written replies, templates, planned posts and their photos, customer list, review requests and private notes.</li>
        <li>A workspace admin can delete contacts, campaigns and users. Other data is kept while the workspace uses PitchGix.</li>
      </ul>

      <H>Security</H>
      <p>Connections are encrypted with HTTPS/TLS, passwords are hashed, mailbox credentials are encrypted at rest, and the database is not reachable through public APIs.</p>

      <H>Contact</H>
      <p>Questions or deletion requests: PitchGix, {ADDRESS}, or through the workspace administrator who invited you.</p>
      <p className="pt-4"><Link href="/home" className="text-brand-600 underline">Back to home</Link></p>
    </article>
  );
}
