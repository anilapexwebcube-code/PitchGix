"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";
import { Icon, SIDE_ICON, type IconName } from "./icons";
import { hasBusinesses, type ToolKey } from "@/lib/tools";
import { unitsFor } from "@/lib/link-building/credit-plan";
import { FOLDERS } from "@/lib/webmail/shared";
import { ADMIN_MENU, CREDITS_ITEM, GMB_ALL, GMB_BUSINESSES, GMB_TOOL_ITEMS, HOME, LINK_MENU, MENUS, MENU_ICONS, OUTREACH_MENU, SUPPORT, SUPPORT_ADMIN, type Labels, type MenuItem as Item } from "@/lib/menu";
import { ComposeButton } from "./compose";
import { FOLDER_ICON, useMailRows, type MailMenu } from "./mail-menu";
import BranchedMenu from "./reactbits/BranchedMenu";

/** `themes`: this person may pick a theme. */
type Access = { tools: readonly ToolKey[]; admin: boolean; themes: boolean };
/** A menu of its own: one row in the main menu, which opens its pages with a back button above them. */
type Group = { key: string; label: string; icon: IconName; items: Item[] };

/** The items of a menu by category, in the order they first appear. */
function sections(items: Item[]) {
  const out: { key: string; label: string; items: Item[] }[] = [];
  for (const n of items) {
    const label = n.section ?? "Pages";
    const s = out.find((x) => x.label === label) ?? out[out.push({ key: label.toLowerCase(), label, items: [] }) - 1];
    s.items.push(n);
  }
  return out;
}

const under = (path: string, href: string) => path === href || path.startsWith(href + "/");
const isOn = (n: Item, path: string) => (n.exact ? path === n.href : under(path, n.href) && !n.not?.some((x) => under(path, x)));

/** The menus this user may open, with the names an admin gave them. */
function groupsFor(access: Access, labels: Labels): Group[] {
  const named = (items: Item[]) => items.map((x) => ({ ...x, label: labels[x.href] ?? x.label, section: x.section && (labels[`section:${x.section}`] ?? x.section) }));
  const gmb = GMB_TOOL_ITEMS.filter((x) => (access.tools as readonly string[]).includes(x.tool));
  return [
    ...(access.tools.includes("outreach") ? [{ key: "sales", label: labels["menu:sales"] ?? MENUS.sales, icon: MENU_ICONS.sales, items: named(OUTREACH_MENU) }] : []),
    ...(gmb.length ? [{ key: "gmb", label: labels["menu:gmb"] ?? MENUS.gmb, icon: MENU_ICONS.gmb, items: named([GMB_ALL, ...(hasBusinesses(access.tools) ? GMB_BUSINESSES : []), ...gmb]) }] : []),
    ...(access.tools.includes("link_building") ? [{ key: "links", label: labels["menu:links"] ?? MENUS.links, icon: MENU_ICONS.links, items: named(LINK_MENU) }] : []),
  ];
}

const row = "pgx-side-item relative flex h-10 w-full shrink-0 items-center gap-3 rounded-[var(--pgx-r-ctl)] px-3 text-left text-sm transition-colors";
const idle = "text-[var(--pgx-side-muted)] hover:bg-[var(--pgx-side-hover)] hover:text-[var(--pgx-side-fg)]";
const lit = "bg-[var(--pgx-side-on)] font-medium text-[var(--pgx-side-on-fg)]";

/** Number of replies waiting: a pill on the full menu, a dot on the icon rail. */
const Count = ({ n }: { n: number }) => n > 0 && (
  <>
    <span className="pgx-side-label rounded-full bg-[var(--pgx-side-badge)] px-1.5 text-[0.6875rem] font-semibold leading-[18px] text-[var(--pgx-side-badge-fg)] tabular-nums">{n > 99 ? "99+" : n}</span>
    <span className="pgx-side-dot absolute right-2 top-2 size-2 rounded-full bg-[var(--pgx-side-badge)] ring-2 ring-[var(--pgx-side-bg)]" />
  </>
);
const names = (label: string, n: number) => ({ "aria-label": n ? `${label}, ${n} need a reply` : label, "data-tip": n ? `${label} · ${n}` : label });

/**
 * The side menu, showing only what this user may open. It follows the page: a Sales Engagement page opens that
 * menu, Team opens the main one. Going back or opening a menu by hand lasts until the next page.
 * Reads the current path, so the layout renders it inside <Suspense> (the path is request data on dynamic routes).
 */
export function Sidebar({ mail, access, labels }: { mail: MailMenu | null; access: Access; labels: Labels }) {
  const path = usePathname(), inbox = mail?.counts.needs ?? 0;
  const folders = useMailRows(mail, labels["/inbox"] ?? "Inbox");
  const nav = useRef<HTMLElement>(null);
  // opened by hand on this page. `key`: the menu, null = main menu. `from`: the menu just left.
  const [choice, setChoice] = useState<{ key: string | null; from: string | null } | null>(null);
  const [presses, setPresses] = useState(0);
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) { setLastPath(path); setChoice(null); }
  const show = (key: string | null, from: string | null) => { setChoice({ key, from }); setPresses((n) => n + 1); };

  const groups = groupsFor(access, labels);
  const current = groups.find((g) => g.items.some((n) => isOn(n, path)));
  const open = choice ? groups.find((g) => g.key === choice.key) : current;

  // the row that was pressed is gone: keyboard focus goes to its counterpart in the menu that replaced it
  useEffect(() => {
    if (presses) nav.current?.querySelector<HTMLElement>("[data-nav-focus]")?.focus({ preventScroll: true });
  }, [presses]);

  const item = (n: Item) => {
    const on = isOn(n, path), count = n.count === "inbox" ? inbox : 0;
    return (
      <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} {...names(n.label, count)} className={cx(row, on ? lit : idle)}>
        <Icon name={n.icon} size={SIDE_ICON} className={on ? "text-[var(--pgx-side-on-icon)]" : undefined} />
        <span className="pgx-side-label flex-1 truncate">{n.label}</span>
        <Count n={count} />
      </Link>
    );
  };
  const divider = <div className="mx-3 my-3 h-px shrink-0 bg-[var(--pgx-side-branch)]" />;

  return (
    <nav ref={nav} aria-label="Main" className="flex flex-1 flex-col px-3">
      {open ? (
        <div key={open.key} className={cx("flex flex-col gap-0.5", presses > 0 && "pgx-nav-in")}>
          <button type="button" data-nav-focus aria-label={`${open.label}: back to the main menu`} data-tip="Back to main menu"
            onClick={() => show(null, open.key)} className={cx(row, idle, "mb-2 font-medium !text-[var(--pgx-side-fg)]")}>
            <Icon name="chevronLeft" size={16} />
            <span className="pgx-side-label flex-1 truncate pr-7 text-center">{open.label}</span>
          </button>
          {/* the full menu: categories branching from a line (React Bits BranchedMenu) */}
          <div className="pgx-side-tree">
            <BranchedMenu color="var(--pgx-side-fg)" mutedColor="var(--pgx-side-muted)" accentColor="var(--pgx-side-name)" activeColor="var(--pgx-side-on-fg)" activeFill="var(--pgx-side-on)" lineColor="var(--pgx-side-branch)" items={sections(open.items).map((sec) => ({
              key: `${open.key}-${sec.key}`, label: sec.label,
              top: sec.items.some((n) => n.href === "/inbox") ? <ComposeButton /> : undefined,
              // the inbox is its folders and labels, like in a mail program
              children: sec.items.flatMap((n) => (n.href === "/inbox" ? folders : [{
                href: n.href, label: n.label, active: isOn(n, path), icon: <Icon name={n.icon} size={SIDE_ICON} className={isOn(n, path) ? "text-[var(--pgx-side-on-icon)]" : undefined} />,
              }])),
            }))} />
          </div>
          {/* the icon rail: one icon per page */}
          <div className="pgx-side-rail flex-col gap-0.5">{open.items.map((n) => (n.href === "/inbox" ? (
            <Fragment key={n.href}>
              <ComposeButton rail />{item(n)}
              {mail?.ready && (["starred", "snoozed", "sent", "drafts"] as const).map((f) => item({ href: `/inbox?in=${f}`, label: FOLDERS[f], icon: FOLDER_ICON[f] }))}
            </Fragment>
          ) : item(n)))}</div>
        </div>
      ) : (
        <div key="main" className={cx("flex flex-col gap-0.5", presses > 0 && "pgx-nav-back")}>
          {groups.length > 0 && item({ ...HOME, label: labels[HOME.href] ?? HOME.label })}
          {groups.map((g) => {
            const on = g === current, count = g.items.some((n) => n.count === "inbox") ? inbox : 0;
            return (
              // opens the menu and its first page; when a page of it is already open, only the menu
              <Link key={g.key} href={g.items[0].href} data-submenu data-nav-focus={choice?.from === g.key || undefined} {...names(g.label, count)} data-tip-full={count ? `${count} need a reply` : undefined}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey || e.shiftKey) return; // a new tab: this one stays as it is
                  if (on) e.preventDefault();
                  show(g.key, null);
                }}
                className={cx(row, on ? lit : idle)}>
                <Icon name={g.icon} size={SIDE_ICON} className={on ? "text-[var(--pgx-side-on-icon)]" : undefined} />
                <span className="pgx-side-label flex-1 truncate">{g.label}</span>
                {/* a dot, not the number: the name needs the room, and the number is on Inbox inside */}
                {count > 0 && <span className="pgx-side-label -mr-1 size-2 shrink-0 rounded-full bg-[var(--pgx-side-badge)]" />}
                {count > 0 && <span className="pgx-side-dot absolute right-2 top-2 size-2 rounded-full bg-[var(--pgx-side-badge)] ring-2 ring-[var(--pgx-side-bg)]" />}
                <Icon name="chevronRight" size={15} className="pgx-side-label -mr-1 opacity-60" />
              </Link>
            );
          })}
          {groups.length === 0 && item({ href: "/welcome", label: "Getting started", icon: "dashboard" })}
          {(access.tools.includes("outreach") || access.tools.includes("gmb_audit")) && item({ href: "/extension", label: "Browser extension", icon: "puzzle" })}
          {item({ ...SUPPORT, href: access.admin ? SUPPORT_ADMIN : SUPPORT.href, label: labels[SUPPORT.href] ?? SUPPORT.label })}
          {access.admin
            ? <>{divider}{ADMIN_MENU.map((n) => item({ ...n, label: labels[n.href] ?? n.label }))}</>
            : <>{unitsFor(access.tools).length > 0 && item({ ...CREDITS_ITEM, label: labels[CREDITS_ITEM.href] ?? CREDITS_ITEM.label })}{access.themes && item({ href: "/appearance", label: labels["/appearance"] ?? "Appearance", icon: "palette" })}</>}
        </div>
      )}
    </nav>
  );
}
