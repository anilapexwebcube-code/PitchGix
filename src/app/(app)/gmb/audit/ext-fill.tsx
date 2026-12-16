"use client";
// "Fetch with extension": the PitchGix browser extension opens the client's Google Maps listing in
// the teammate's own Chrome, reads the details and the reviews, and this fills the audit form.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, Notice } from "@/components/ui";
import { insightsFrom, type ExtResult } from "@/lib/gmb/extension";
import type { ReviewInsights } from "@/lib/gmb/types";
import { setChoice, setField } from "./google-fill";

type Ext = "checking" | "missing" | string; // a version string when installed

function talk(id: string, onMsg: (m: Record<string, unknown>) => void) {
  const h = (e: MessageEvent) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const m = e.data as Record<string, unknown> | null;
    if (m && m.source === "pgx-ext" && m.id === id) onMsg(m);
  };
  window.addEventListener("message", h);
  return () => window.removeEventListener("message", h);
}

const newId = () => Math.random().toString(36).slice(2);

export function ExtensionFill({ mapsUrl, editHref }: { mapsUrl: string; editHref: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ext, setExt] = useState<Ext>("checking");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [msg, setMsg] = useState<{ tone: "green" | "amber" | "red"; lines: string[] } | null>(null);
  const [insights, setInsights] = useState<ReviewInsights | null>(null);

  useEffect(() => {
    const id = newId();
    const stop = talk(id, (m) => { if (m.type === "pong") setExt(String(m.version || "1")); });
    const timer = setTimeout(() => setExt((v) => (v === "checking" ? "missing" : v)), 1200);
    window.postMessage({ source: "pgx-page", type: "ping", id }, location.origin);
    return () => { stop(); clearTimeout(timer); };
  }, []);

  function apply(r: ExtResult) {
    const form = ref.current?.closest("form");
    if (!form) return;
    if (!r.ok) { setMsg({ tone: "red", lines: [r.error] }); return; }
    const p = r.place;
    const filled: string[] = [];
    const put = (name: string, v: string | number | null | undefined, label: string) => {
      if (v == null || v === "") return;
      setField(form, name, v);
      filled.push(label);
    };
    setChoice(form, "hasProfile", "yes");
    setChoice(form, "source", "maps");
    put("businessName", p.name, "name");
    put("primaryCategory", p.category, "main category");
    put("phone", p.phone, "phone");
    put("websiteLink", p.website, "website link");
    put("address", p.address, "address");
    put("rating", p.rating, "rating");
    put("reviews", p.reviews, "number of reviews");
    if (p.hoursSet !== "unknown") { setChoice(form, "hoursSet", p.hoursSet); filled.push("hours"); }
    if (p.claimLink) { setChoice(form, "verified", "no"); filled.push("verified (not claimed)"); }

    const rv = r.reviews;
    const total = p.reviews ?? 0;
    let ins: ReviewInsights | null = null;
    if (rv.histogram) {
      [5, 4, 3, 2, 1].forEach((s, i) => setField(form, `stars${s}`, rv.histogram![i]));
      filled.push("star breakdown");
    }
    if (total > 0 && rv.list.length) {
      ins = insightsFrom(rv, total);
      if (ins.last30 != null) put("reviewsLast30", ins.last30, "new reviews in 30 days");
      if (ins.complete) put("unrepliedReviews", ins.read - ins.replied, "reviews without a reply");
    } else if (total === 0) {
      put("reviewsLast30", 0, "new reviews in 30 days");
      put("unrepliedReviews", 0, "reviews without a reply");
    }
    setInsights(ins);

    const lines = [`Filled from Google Maps: ${filled.join(", ")}.`];
    if (ins) lines.push(`Read ${ins.read} of ${ins.total} reviews${ins.sortedNewest ? ", newest first" : ""}.`);
    const warn = rv.signedOut || rv.signInAsked || (ins != null && !ins.complete);
    if (rv.signedOut || rv.signInAsked) lines.push("Google shows all reviews only to people signed in to Google. Sign in to Google in this browser and fetch again to read every review.");
    else if (ins && !ins.complete) lines.push("Not every review loaded, so \"reviews without a reply\" is left for you; the review details below cover the ones read.");
    if (r.missing.length) lines.push(`Not found on the listing: ${r.missing.join(", ")}.`);
    lines.push("Still fill by hand: description, photos, services, posts and booking link (Google Maps does not show them reliably).");
    setMsg({ tone: warn ? "amber" : "green", lines });
  }

  function fetchNow() {
    const id = newId();
    setBusy(true);
    setMsg(null);
    setProgress("Starting the extension…");
    const stop = talk(id, (m) => {
      if (m.type === "gmb-progress") setProgress(String(m.text || ""));
      if (m.type === "gmb-result") {
        stop();
        setBusy(false);
        setProgress("");
        apply(m as unknown as ExtResult);
      }
    });
    window.postMessage({ source: "pgx-page", type: "gmb-fetch", id, url: mapsUrl, maxReviews: 500 }, location.origin);
  }

  return (
    <div ref={ref} className="space-y-2">
      <input type="hidden" name="reviewInsights" value={insights ? JSON.stringify(insights) : ""} />
      {!mapsUrl ? (
        <Notice tone="amber">Save the client&apos;s Google Maps link first, then the extension can read the listing. <Link href={editHref} className="font-medium underline">Edit the client</Link></Notice>
      ) : ext === "missing" ? (
        <Notice tone="amber">Install the PitchGix browser extension to read the full listing and every review in one click. <Link href="/gmb/extension" className="font-medium underline">How to install</Link> (then refresh this page)</Notice>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={fetchNow} disabled={busy || ext === "checking"}>{busy ? "Reading Google Maps…" : "Fetch with extension"}</Button>
          <span className="text-xs text-slate-500">{busy ? progress : ext === "checking" ? "Looking for the extension…" : "Opens the listing in a small window, reads the details and every review, then closes it."}</span>
        </div>
      )}
      {msg && <Notice tone={msg.tone}>{msg.lines.map((l) => <span key={l} className="block">{l}</span>)}</Notice>}
      {insights && <InsightsBox i={insights} />}
    </div>
  );
}

function InsightsBox({ i }: { i: ReviewInsights }) {
  const pct = i.read ? Math.round((i.replied / i.read) * 100) : 0;
  return (
    <div className="rounded-xl border border-line bg-slate-50 p-3 text-sm text-slate-700">
      <p className="font-medium text-slate-900">Reviews read by the extension</p>
      <ul className="mt-1 grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
        <li>Owner replied to {i.replied} of {i.read} ({pct}%)</li>
        <li>Newest review: {i.newestAgo || "not known"}</li>
        <li>New in the last 30 days: {i.last30 ?? "not known"}</li>
        <li>New in the last 90 days: {i.last90 ?? "not known"}</li>
        <li>1–2 star reviews without a reply: {i.negativeUnreplied}</li>
      </ul>
      <p className="mt-1 text-xs text-slate-500">Saved with the audit when you click Run the audit.</p>
    </div>
  );
}
