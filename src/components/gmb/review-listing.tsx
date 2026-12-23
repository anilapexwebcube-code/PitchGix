"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { mapsUrlForListing } from "@/lib/gmb/review-link";

export type ListingInfo = {
  name: string;
  address: string;
  category: string;
  status: string;
  placeIdChanged: boolean;
};

/** A link that is ready to create once the user confirms the business. `listing` is null if Google couldn't be asked. */
export type ReviewTarget = {
  reviewUrl: string;
  placeId: string | null;
  cid: string | null;
  listing: ListingInfo | null;
};

const STATUS_WARNINGS: Record<string, string> = {
  temporarily_closed: "Google shows this business as temporarily closed. Customers may not be able to leave reviews until it reopens.",
  permanently_closed: "Google shows this business as permanently closed, so new reviews may not be accepted. Check that you picked the right listing.",
};

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
      <Icon name="alert" size={17} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function ConfirmListing({ target, onConfirm, onReject }: { target: ReviewTarget; onConfirm: () => void; onReject: () => void }) {
  const { listing, placeId, cid } = target;
  const statusWarning = listing ? STATUS_WARNINGS[listing.status] : undefined;
  return (
    <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/50 p-3" role="group" aria-labelledby="confirm-listing-title">
      <p id="confirm-listing-title" className="mb-2 text-sm font-semibold text-slate-800">
        {listing ? "Is this the right business?" : "We couldn’t confirm the business name"}
      </p>
      {listing ? (
        <div className="rounded-lg border border-slate-200 bg-surface px-3 py-2.5">
          <p className="break-words font-medium text-slate-900">{listing.name}</p>
          <p className="mt-0.5 break-words text-sm text-slate-600">{listing.address || "No public address (common for businesses that travel to customers)"}</p>
          {listing.category && <p className="mt-0.5 text-xs text-slate-500">{listing.category}</p>}
        </div>
      ) : (
        <p className="text-sm text-slate-600">Google Maps didn’t answer just now. The link looks correct, but open it and check the business before you share it.</p>
      )}
      {statusWarning && <Note>{statusWarning}</Note>}
      {listing?.placeIdChanged && <Note>Google lists this business under a slightly different Place ID, so your link will use the current one.</Note>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onConfirm}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-btn px-4 text-sm font-semibold text-btn-fg transition hover:bg-btn-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
          <Icon name="check" size={16} />
          {listing ? "Yes, create the link" : "Create the link anyway"}
        </button>
        <button type="button" onClick={onReject}
          className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-300 bg-surface px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
          {listing ? "No, search again" : "Cancel"}
        </button>
        {placeId && (
          <a href={mapsUrlForListing(placeId, cid)} target="_blank" rel="noopener noreferrer"
            className="rounded px-1 text-sm font-medium text-brand-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
            View on Google Maps
          </a>
        )}
      </div>
    </div>
  );
}

export type DestinationState = "testing" | "opens" | "mismatch" | "broken" | "unavailable";

type Tone = "ok" | "warn" | "bad" | "wait";
const TONES: Record<Tone, { icon: "check" | "alert" | "x" | "refresh"; className: string; label: string }> = {
  ok: { icon: "check", className: "text-emerald-600", label: "Passed" },
  warn: { icon: "alert", className: "text-amber-600", label: "Not confirmed" },
  bad: { icon: "x", className: "text-red-600", label: "Failed" },
  wait: { icon: "refresh", className: "animate-spin text-slate-400 motion-reduce:animate-none", label: "Checking" },
};

const DESTINATION: Record<DestinationState, { tone: Tone; text: string }> = {
  testing: { tone: "wait", text: "Testing where the link leads…" },
  opens: { tone: "ok", text: "The link leads to Google’s review form" },
  mismatch: { tone: "bad", text: "The link leads to a different business. Use the business’s Google Maps link to create a new one." },
  broken: { tone: "bad", text: "The link doesn’t lead to a Google review form. Use the business’s Google Maps link to create a new one." },
  unavailable: { tone: "warn", text: "Google didn’t answer the test. Try again in a moment." },
};

function CheckRow({ tone, children }: { tone: Tone; children: ReactNode }) {
  const { icon, className, label } = TONES[tone];
  return (
    <li className="flex items-start gap-2 text-sm text-slate-700">
      <Icon name={icon} size={16} className={`mt-0.5 shrink-0 ${className}`} />
      <span className="min-w-0 break-words"><span className="sr-only">{label}: </span>{children}</span>
    </li>
  );
}

export function LinkChecks({ target, destination, onRetest }: { target: ReviewTarget; destination: DestinationState; onRetest: () => void }) {
  const { listing, placeId, cid } = target;
  const name = listing?.name;
  return (
    <div className="mt-5 border-t border-slate-200 pt-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-900">Link check</h3>
        <button type="button" onClick={onRetest} disabled={destination === "testing"}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60">
          <Icon name="refresh" size={15} />
          Test again
        </button>
      </div>
      <ul className="space-y-2">
        {name
          ? <CheckRow tone="ok">Google lists this business as <strong className="font-semibold">{name}</strong></CheckRow>
          : <CheckRow tone="warn">The business name couldn’t be confirmed</CheckRow>}
        <CheckRow tone={DESTINATION[destination].tone}>{DESTINATION[destination].text}</CheckRow>
      </ul>
      <p className="mt-3 text-xs leading-5 text-slate-500">
        Last step for you: choose Test Link while signed in to Google and check that the form shows {name ?? "your business"}. Google shows the form only to signed-in people, so it can’t be checked automatically.
      </p>
      {placeId && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium text-brand-700">Listing details</summary>
          <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-slate-600 sm:grid-cols-[auto_1fr]">
            {listing?.address && <><dt className="font-medium text-slate-700">Address</dt><dd className="break-words">{listing.address}</dd></>}
            <dt className="font-medium text-slate-700">Place ID</dt><dd className="select-all break-all font-mono text-xs leading-5">{placeId}</dd>
            {cid && <><dt className="font-medium text-slate-700">CID</dt><dd className="select-all break-all font-mono text-xs leading-5">{cid}</dd></>}
            <dt className="font-medium text-slate-700">Listing</dt>
            <dd><a href={mapsUrlForListing(placeId, cid)} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">View on Google Maps</a></dd>
          </dl>
        </details>
      )}
    </div>
  );
}
