// What the side menu lists. Safe to import from client components: the sidebar draws it, the Appearance page renames it.
import type { IconName } from "@/components/icons";
import { GMB_TOOLS } from "./tools";

/** `section`: the category it is listed under inside its menu. */
export type MenuItem = { href: string; label: string; icon: IconName; count?: "inbox"; exact?: boolean; section?: string; /** addresses below its own that have an item of their own */ not?: string[] };

/** The main dashboard: the first row of the main menu, above the two menus. */
export const HOME: MenuItem = { href: "/", label: "Dashboard", icon: "dashboard", exact: true };

export const OUTREACH_MENU: MenuItem[] = [
  { href: "/sales", label: "Sales dashboard", icon: "dashboard", section: "Overview" },
  { href: "/inbox", label: "Inbox", icon: "inbox", count: "inbox", section: "Inbox" },
  { href: "/tracking", label: "Email tracking", icon: "eye", section: "Inbox" },
  { href: "/campaigns", label: "Campaigns", icon: "campaigns", section: "Outreach" },
  { href: "/contacts", label: "Contacts", icon: "contacts", section: "Outreach" },
  { href: "/lists", label: "Lists", icon: "lists", section: "Outreach" },
  { href: "/templates", label: "Templates", icon: "templates", section: "Outreach" },
  { href: "/reply-desk", label: "Get Replies", icon: "replyDesk", section: "Outreach" },
  { href: "/deals", label: "Deals", icon: "deals", section: "Pipeline" },
  { href: "/mailboxes", label: "Mailboxes", icon: "mailboxes", section: "Sending" },
  { href: "/suppression", label: "Do-not-contact", icon: "block", section: "Sending" },
];

export const LINK_MENU: MenuItem[] = [
  { href: "/link-building", label: "Link campaigns", icon: "campaigns", section: "Plan", not: ["/link-building/links"] },
  { href: "/link-building/links", label: "My Links", icon: "link", section: "Plan" },
];

// GMB Tools menu: each tool's category, its place in the menu, and a shorter name where the menu needs one
export const GMB_MENU: Record<string, { section: string; label?: string }> = {
  gmb_audit: { section: "Audit tools", label: "Business profile audit" },
  gmb_deep_audit: { section: "Audit tools" },
  gmb_audit_widget: { section: "Audit tools", label: "Widget audit" },
  gmb_site_audit: { section: "Audit tools" },
  gmb_suspension_check: { section: "Audit tools" },
  gmb_reviews: { section: "Tools" },
  gmb_get_reviews: { section: "Tools" },
  gmb_posts: { section: "Tools" },
  gmb_grid_scan: { section: "Tools" },
  gmb_rank_alerts: { section: "Tools" },
  gmb_review_link: { section: "Tools", label: "Review link and QR code" },
  gmb_meta_tags: { section: "AI tools", label: "AI meta tag generator" },
  gmb_review_reply: { section: "AI tools" },
};
const GMB_KEYS = Object.keys(GMB_MENU);

/** The GMB tools in menu order. */
export const GMB_TOOL_ITEMS: (MenuItem & { tool: string })[] = [...GMB_TOOLS]
  .sort((a, b) => (GMB_KEYS.indexOf(a.key) + 1 || 99) - (GMB_KEYS.indexOf(b.key) + 1 || 99))
  .map((x) => ({ tool: x.key, href: x.href, label: GMB_MENU[x.key]?.label ?? x.label, icon: x.icon, section: GMB_MENU[x.key]?.section ?? "Tools" }));
export const GMB_ALL: MenuItem = { href: "/gmb", label: "All GMB tools", icon: "grid", exact: true, section: "Overview" };
/** In the main menu, for an admin and for everyone with a tool that uses credits. */
export const CREDITS_ITEM: MenuItem = { href: "/credits", label: "Credits", icon: "dollar" };
export const GMB_BUSINESSES: MenuItem[] = [
  // not lit on /gmb/businesses/google, which has its own item
  { href: "/gmb/businesses", label: "All businesses", icon: "building", section: "Businesses", not: ["/gmb/businesses/google"] },
  { href: "/gmb/birdeye", label: "Birdeye view", icon: "binoculars", section: "Businesses" },
  { href: "/gmb/businesses/google", label: "Business accounts", icon: "store", section: "Businesses" },
];
/** One item for everyone. It opens a user's own tickets, and for an admin every user's (`SUPPORT_ADMIN`). */
export const SUPPORT: MenuItem = { href: "/support", label: "Support", icon: "headset" };
export const SUPPORT_ADMIN = "/support/all";
export const ADMIN_MENU: MenuItem[] = [
  { href: "/users", label: "Users", icon: "contacts" },
  CREDITS_ITEM,
  { href: "/activity", label: "Activity", icon: "clock" },
  { href: "/team", label: "Team", icon: "team" },
  { href: "/appearance", label: "Appearance", icon: "palette" },
  { href: "/settings", label: "Settings", icon: "settings" },
];
export const MENUS = { sales: "Sales Engagement", gmb: "GMB Tools", links: "Link Building" } as const;

export const MENU_ICONS: Record<keyof typeof MENUS, IconName> = { sales: "megaphone", gmb: "store", links: "link" };

/** An admin's own names. Keys: a page's address, "menu:sales", or "section:Outreach". Missing = the usual name. */
export type Labels = Record<string, string>;
const sectionsOf = (items: MenuItem[]) => [...new Set(items.map((x) => x.section).filter((x): x is string => !!x))];
const gmbItems = [GMB_ALL, ...GMB_BUSINESSES, ...GMB_TOOL_ITEMS];

/** Everything that can be renamed, in groups, for the Appearance page. */
export const RENAMABLE: { title: string; items: { key: string; label: string; icon?: IconName }[] }[] = [
  { title: "Menus", items: [{ key: HOME.href, label: HOME.label, icon: HOME.icon }, ...(Object.keys(MENUS) as (keyof typeof MENUS)[]).map((k) => ({ key: `menu:${k}`, label: MENUS[k], icon: MENU_ICONS[k] })), { key: SUPPORT.href, label: SUPPORT.label, icon: SUPPORT.icon }] },
  { title: MENUS.sales, items: OUTREACH_MENU.map((x) => ({ key: x.href, label: x.label, icon: x.icon })) },
  { title: MENUS.gmb, items: gmbItems.map((x) => ({ key: x.href, label: x.label, icon: x.icon })) },
  { title: MENUS.links, items: LINK_MENU.map((x) => ({ key: x.href, label: x.label, icon: x.icon })) },
  { title: "Admin", items: ADMIN_MENU.map((x) => ({ key: x.href, label: x.label, icon: x.icon })) },
  { title: "Category headings", items: [...new Set([...sectionsOf(OUTREACH_MENU), ...sectionsOf(gmbItems), ...sectionsOf(LINK_MENU)])].map((s) => ({ key: `section:${s}`, label: s })) },
];
export const RENAMABLE_KEYS = new Set(RENAMABLE.flatMap((g) => g.items.map((x) => x.key)));
export const LABEL_MAX = 28;
