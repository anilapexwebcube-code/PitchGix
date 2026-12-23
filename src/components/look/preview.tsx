"use client";
import type { CSSProperties } from "react";
import { Icon, type IconName } from "@/components/icons";
import { Badge, Button, Input, cx } from "@/components/ui";
import { TEXT_SIZES, colourVars, shapeVars, type Look } from "@/lib/look/theme";

/** The look's variables on one element: everything inside is drawn in that look, whatever the page around it uses. */
const scope = (look: Look, dark: boolean): CSSProperties =>
  ({ ...shapeVars(look), ...colourVars(look, dark), fontFamily: "var(--pgx-font), system-ui, sans-serif", colorScheme: dark ? "dark" : "light", color: "var(--pgx-ink)" }) as CSSProperties;

/** A small drawing of the app, for the cards to choose from. */
export function Thumbnail({ look, dark }: { look: Look; dark: boolean }) {
  const bar = (w: string, c: string) => <span className="block h-1.5 rounded-full" style={{ width: w, background: c }} />;
  return (
    <span aria-hidden="true" style={scope(look, dark)} className="flex h-36 w-full overflow-hidden rounded-xl border border-[var(--pgx-card-border)] bg-canvas">
      <span className="flex w-[27%] flex-col gap-2 border-r border-[var(--pgx-side-line)] bg-[var(--pgx-side-bg)] p-2.5">
        <span className="mb-1 size-4 rounded-md bg-btn" />
        <span className="-mx-1 rounded-md bg-[var(--pgx-side-on)] px-1 py-1.5">{bar("80%", "var(--pgx-side-on-icon)")}</span>
        {bar("70%", "var(--pgx-side-muted)")}{bar("85%", "var(--pgx-side-muted)")}{bar("60%", "var(--pgx-side-muted)")}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <span className="text-base font-bold leading-none text-slate-900">Aa</span>
        <span className="grid grid-cols-2 gap-2">
          {[0, 1].map((i) => <span key={i} className="flex flex-col gap-1.5 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-2.5 shadow-[var(--pgx-card-shadow)]">{bar("55%", "var(--color-slate-900)")}{bar("85%", "var(--color-slate-300)")}</span>)}
        </span>
        <span className="mt-auto flex items-center gap-1.5">
          <span className="h-5 w-14 rounded-[var(--pgx-r-ctl)] bg-btn shadow-[var(--pgx-btn-shadow)]" />
          <span className="h-5 w-10 rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface" />
          <span className="ml-auto h-4 w-8 rounded-full bg-brand-100" />
        </span>
      </span>
    </span>
  );
}

const MENU: [IconName, string][] = [["dashboard", "Dashboard"], ["building", "Businesses"], ["reviews", "Reviews"], ["calendar", "Calendar"], ["settings", "Settings"]];

/** A page of the app in one look, to judge it while choosing. */
export function Preview({ look, dark, name }: { look: Look; dark: boolean; name: string }) {
  return (
    // zoom stands in for the text size, which in the app is the page's own font size
    <div className={cx("@container overflow-hidden rounded-2xl border border-[var(--pgx-card-border)]", dark && "dark")} style={{ ...scope(look, dark), zoom: TEXT_SIZES[look.text].pct / 100 }}>
      <div className="flex bg-canvas" inert>
        <div className="hidden w-44 shrink-0 flex-col gap-0.5 border-r border-[var(--pgx-side-line)] bg-[var(--pgx-side-bg)] p-3 @xl:flex">
          <p className="mb-3 truncate px-2 pt-1 text-base font-bold text-[var(--pgx-side-fg)]">{name}</p>
          {MENU.map(([icon, label], i) => (
            <span key={label} className={cx("flex h-9 items-center gap-2.5 rounded-[var(--pgx-r-ctl)] px-2.5 text-sm", i === 1 ? "bg-[var(--pgx-side-on)] font-medium text-[var(--pgx-side-on-fg)]" : "text-[var(--pgx-side-muted)]")}>
              <Icon name={icon} size={18} className={i === 1 ? "text-[var(--pgx-side-on-icon)]" : undefined} />{label}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1 space-y-4 p-4 @xl:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-xl font-bold text-slate-900">Businesses</p><p className="text-sm text-slate-500">3 businesses, 12 scans this month</p></div>
            <div className="flex gap-2"><Button type="button" variant="secondary"><Icon name="download" size={15} />Export</Button><Button type="button"><Icon name="plus" size={15} />Add</Button></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[["Map score", "84"], ["Reviews", "126"], ["Calls", "38"]].map(([l, n]) => (
              <div key={l} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-3 shadow-[var(--pgx-card-shadow)]"><p className="truncate text-xs text-slate-500">{l}</p><p className="text-xl font-bold text-slate-900">{n}</p></div>
            ))}
          </div>
          <div className="space-y-3 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
            <div className="pgx-seg">
              {["All", "Waiting", "Done"].map((x, i) => <button key={x} type="button" aria-pressed={i === 0}>{x}</button>)}
            </div>
            <Input readOnly tabIndex={-1} placeholder="Search a business" />
            <div className="overflow-hidden rounded-xl border border-line text-sm">
              <div className="flex justify-between bg-[var(--pgx-thead)] px-3 py-2 text-xs font-semibold text-[var(--pgx-thead-fg)]"><span>Name</span><span>Status</span></div>
              <div className="flex items-center justify-between bg-[var(--pgx-selected)] px-3 py-2"><span className="font-medium text-slate-900">City Dental</span><Badge tone="green">Live</Badge></div>
              {([["Green Cafe", "Waiting"], ["Lake Hotel", "Live"], ["Sun Bakery", "Failed"], ["Hill Gym", "Waiting"]] as const).map(([n, state]) => (
                <div key={n} className="flex items-center justify-between border-t border-line px-3 py-2"><span className="font-medium text-brand-700">{n}</span><Badge tone={state === "Live" ? "green" : state === "Failed" ? "red" : undefined}>{state}</Badge></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
