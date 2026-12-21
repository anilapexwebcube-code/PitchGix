"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { dataUrlToBytes, QrCustomizer, renderQrPdf, renderQrPng } from "@/components/gmb/qr-designer";
import { usePlaceSuggest } from "@/components/gmb/place-suggest";
import { ConfirmListing, LinkChecks, type DestinationState, type ReviewTarget } from "@/components/gmb/review-listing";
import { Icon } from "@/components/icons";
import { LinkButton } from "@/components/ui";
import { DEFAULT_QR_DESIGN, qrContrast, qrFileName, qrSvg, type QrDesign, type QrLogo } from "@/lib/gmb/qr-design";
import {
  cidFromGoogleUrl,
  cidFromPlaceId,
  generateGoogleReviewLink,
  isBusinessPlaceId,
  parseReviewInput,
  ReviewLinkInputError,
} from "@/lib/gmb/review-link";

type PlaceChoice = { placeId: string; name: string; address: string };
type DownloadFormat = "png" | "svg" | "pdf";

type InputFormProps = {
  value: string;
  error: string | null;
  isResolving: boolean;
  placeChoices: PlaceChoice[];
  target: ReviewTarget | null;
  onConfirmTarget: () => void;
  onRejectTarget: () => void;
  onChange: (value: string) => void;
  onSelectPlace: (place: PlaceChoice) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

/** One line of text that names a business (not a link, an ID or embed code): worth suggesting listings for. */
function looksLikeName(text: string) {
  if (text.includes("\n") || text.trim().length > 120) return false;
  try {
    return parseReviewInput(text).kind === "search";
  } catch {
    return false;
  }
}

function InputForm({ value, error, isResolving, placeChoices, target, onConfirmTarget, onRejectTarget, onChange, onSelectPlace, onSubmit }: InputFormProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const suggest = usePlaceSuggest({
    term: value,
    enabled: !isResolving && !target && picked !== value && looksLikeName(value),
    onPick: (place) => {
      if (!isBusinessPlaceId(place.placeId)) return;
      setPicked(place.name);
      onChange(place.name);
      onSelectPlace(place);
    },
  });
  return (
    <section className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm sm:p-6" aria-labelledby="input-title">
      <div className="mb-5 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <Icon name="pin" size={19} />
        </span>
        <div>
          <h2 id="input-title" className="font-semibold text-slate-900">Your business link</h2>
          <p className="text-sm text-slate-500">Paste a Place ID, Maps URL, review link, or business name</p>
        </div>
      </div>
      <form onSubmit={(event) => { suggest.close(); onSubmit(event); }}>
        <label htmlFor="google-review-input" className="mb-2 block text-sm font-medium text-slate-700">
          Google Place ID, Maps URL, review link, or business name
        </label>
        <div className="relative">
          <textarea
            id="google-review-input"
            {...suggest.inputProps}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            disabled={isResolving}
            placeholder="Start typing a business name, or paste a Maps link or Place ID"
            rows={3}
            autoComplete="off"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "review-input-error review-input-help" : "review-input-help"}
            className="block w-full resize-y rounded-xl border border-slate-300 bg-surface px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-3 focus:ring-brand-100"
          />
          {suggest.list}
        </div>
        <p id="review-input-help" className="mt-2 text-xs leading-5 text-slate-500">
          Full and shortened Google Maps links, text copied from the Share button, map embed code, g.page links, Place IDs, and CIDs all work. You confirm the business before we create its link.
        </p>
        {error && (
          <p id="review-input-error" role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <Icon name="alert" size={17} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}
        {placeChoices.length > 0 && (
          <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/50 p-3" aria-label="Choose the matching business">
            <p className="mb-2 text-sm font-semibold text-slate-800">{placeChoices.length === 1 ? "Select this business if it’s the right one" : "Choose the correct business"}</p>
            <ul className="space-y-2">
              {placeChoices.map((place) => (
                <li key={place.placeId}>
                  <button
                    type="button"
                    onClick={() => onSelectPlace(place)}
                    className="flex w-full flex-col items-start rounded-lg border border-slate-200 bg-surface px-3 py-2.5 text-left transition hover:border-brand-400 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
                  >
                    <span className="font-medium text-slate-900">{place.name}</span>
                    <span className="mt-0.5 text-sm text-slate-600">{place.address}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {target ? (
          <ConfirmListing target={target} onConfirm={onConfirmTarget} onReject={onRejectTarget} />
        ) : (
          <button
            type="submit"
            disabled={isResolving}
            className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-btn px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-btn-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
          >
            <Icon name="qr" size={17} />
            {isResolving ? "Finding your business…" : "Generate review link"}
          </button>
        )}
      </form>
      <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
        <Icon name="shield" size={15} className="text-emerald-600" />
        Lookups run on our server, so no Google API key is exposed in your browser.
      </p>
    </section>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPlaceChoice(value: unknown): value is PlaceChoice {
  return isRecord(value)
    && typeof value.placeId === "string"
    && typeof value.name === "string"
    && typeof value.address === "string";
}

async function postGeneratorApi(path: string, body: Record<string, string>) {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ReviewLinkInputError("We couldn’t reach the Google Maps service. Please try again.");
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ReviewLinkInputError("Google Maps returned an unexpected response. Please try again.");
  }
  if (!isRecord(data)) {
    throw new ReviewLinkInputError("Google Maps returned an unexpected response. Please try again.");
  }
  if (!response.ok) {
    throw new ReviewLinkInputError(
      typeof data.message === "string" ? data.message : "Google Maps couldn’t process this request. Please try again.",
      response.status >= 500 || response.status === 429 ? "unavailable" : response.status === 404 ? "not_found" : "invalid_input",
    );
  }
  return data;
}

const isUnavailable = (error: unknown) => error instanceof ReviewLinkInputError && error.code === "unavailable";

/** Looks up the business behind an ID. Without an answer from Google, a known link can still be used unconfirmed. */
async function findTarget(placeId: string | null, cid: string | null, existingUrl: string | null): Promise<ReviewTarget> {
  try {
    const { listing } = await postGeneratorApi("/api/gmb/search-places", placeId ? { placeId } : { cid: cid ?? "" });
    const details: Record<string, unknown> = isRecord(listing) ? listing : {};
    if (!isPlaceChoice(listing)) {
      throw new ReviewLinkInputError("Google Maps returned an unexpected response. Please try again.", "unavailable");
    }
    return {
      reviewUrl: existingUrl ?? generateGoogleReviewLink(listing.placeId),
      placeId: listing.placeId,
      cid: cidFromPlaceId(listing.placeId) ?? cid,
      listing: {
        name: listing.name,
        address: listing.address,
        category: typeof details.category === "string" ? details.category : "",
        status: typeof details.status === "string" ? details.status : "unknown",
        placeIdChanged: details.placeIdChanged === true && !existingUrl,
      },
    };
  } catch (error) {
    const reviewUrl = existingUrl ?? (placeId ? generateGoogleReviewLink(placeId) : null);
    if (!isUnavailable(error) || !reviewUrl) throw error;
    return { reviewUrl, placeId, cid: cid ?? (placeId ? cidFromPlaceId(placeId) : null), listing: null };
  }
}

type ResultPanelProps = {
  target: ReviewTarget | null;
  destination: DestinationState;
  qrDataUrl: string | null;
  qrScannable: boolean;
  qrError: string | null;
  downloadError: string | null;
  copyState: "idle" | "copied" | "error";
  onCopy: () => void;
  onRetest: () => void;
  onDownload: (format: DownloadFormat) => void;
};

function ResultPanel({ target, destination, qrDataUrl, qrScannable, qrError, downloadError, copyState, onCopy, onRetest, onDownload }: ResultPanelProps) {
  const reviewUrl = target?.reviewUrl ?? null;
  const titleRef = useRef<HTMLHeadingElement>(null);

  // The button that created the link is gone now, so keyboard and phone users are taken to the result.
  useEffect(() => {
    if (reviewUrl) titleRef.current?.focus();
  }, [reviewUrl]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm sm:p-6" aria-labelledby="result-title" aria-live="polite">
      <div className="mb-5 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
          <Icon name="check" size={19} />
        </span>
        <div>
          <h2 id="result-title" ref={titleRef} tabIndex={-1} className="scroll-mt-24 font-semibold text-slate-900 outline-none">Your review link</h2>
          <p className="break-words text-sm text-slate-500">{target?.listing ? `For ${target.listing.name}` : "Ready to share with your customers"}</p>
        </div>
      </div>

      {target && reviewUrl ? (
        <>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="break-all text-sm leading-6 text-slate-700">{reviewUrl}</p>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" onClick={onCopy}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-surface px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
              <Icon name={copyState === "copied" ? "check" : "templates"} size={16} />
              {copyState === "copied" ? "Copied!" : copyState === "error" ? "Copy failed" : "Copy Link"}
            </button>
            <a href={reviewUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 text-sm font-medium text-white transition hover:bg-slate-700 dark:bg-btn dark:hover:bg-btn-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500">
              <Icon name="arrowRight" size={16} />
              Test Link
            </a>
          </div>
          {copyState === "error" && (
            <p role="status" className="mt-2 text-xs text-red-700">
              Clipboard access was blocked. Select the link above and copy it manually.
            </p>
          )}

          <LinkChecks target={target} destination={destination} onRetest={onRetest} />

          <div className="mt-5 border-t border-slate-200 pt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Scan to leave a review</h3>
                <p className="mt-0.5 text-xs text-slate-500">Print it or add it to your counter</p>
              </div>
              {qrDataUrl && (
                <div className="flex items-center gap-2" role="group" aria-label="Download QR code">
                  {(["png", "svg", "pdf"] as const).map((format) => (
                    <button key={format} type="button" onClick={() => onDownload(format)} disabled={!qrScannable}
                      aria-label={`Download QR code as ${format.toUpperCase()}`}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50">
                      <Icon name="download" size={15} />
                      {format.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {downloadError && <p role="status" className="mb-3 text-xs text-red-700">{downloadError}</p>}
            <div className="grid min-h-52 place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
              {qrDataUrl ? (
                <Image src={qrDataUrl} alt="QR code that opens this Google review link" width={192} height={192} unoptimized className="size-48 rounded-lg" />
              ) : qrError ? (
                <p role="alert" className="max-w-xs text-center text-sm text-red-700">{qrError}</p>
              ) : (
                <p className="text-sm text-slate-500">Creating your QR code…</p>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="grid min-h-72 place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <div className="max-w-xs">
            <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-surface text-slate-400 shadow-sm">
              <Icon name="qr" size={24} />
            </span>
            <p className="font-medium text-slate-700">Your link and QR code will show up here</p>
            <p className="mt-1 text-sm leading-5 text-slate-500">Add a business name or Google Maps URL to create a shareable review link.</p>
          </div>
        </div>
      )}
    </section>
  );
}

type CardSize = "4x6" | "5x7" | "3x3";

const CARD_SIZES: Record<CardSize, { label: string; width: number; height: number }> = {
  "4x6": { label: "4 × 6 inches", width: 4, height: 6 },
  "5x7": { label: "5 × 7 inches", width: 5, height: 7 },
  "3x3": { label: "3 × 3 inches", width: 3, height: 3 },
};

function PrintableReviewCard({ qrDataUrl, defaultName }: { qrDataUrl: string; defaultName: string }) {
  const [businessName, setBusinessName] = useState(defaultName.slice(0, 60));
  const [message, setMessage] = useState("");
  const [size, setSize] = useState<CardSize>("4x6");
  const dimensions = CARD_SIZES[size];

  return (
    <section className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm sm:p-6" aria-labelledby="print-card-title">
      <div className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Print-ready</p>
        <h2 id="print-card-title" className="mt-1 text-xl font-bold text-slate-900">Make a review card</h2>
        <p className="mt-1 text-sm text-slate-500">Set your message and size, then print at 100% scale.</p>
      </div>
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_minmax(220px,0.8fr)]">
        <div className="space-y-4">
          <label className="block text-sm font-medium text-slate-700">
            Business name <span className="font-normal text-slate-500">(optional)</span>
            <input value={businessName} onChange={(event) => setBusinessName(event.target.value)} maxLength={60}
              placeholder="Your business name"
              className="mt-1.5 block h-10 w-full rounded-xl border border-slate-300 bg-surface px-3 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-100" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Custom message <span className="font-normal text-slate-500">(optional)</span>
            <textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={140} rows={3}
              placeholder="Thanks for supporting our business!"
              className="mt-1.5 block w-full resize-y rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-100" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Card size
            <select value={size} onChange={(event) => {
              const nextSize = event.target.value;
              if (nextSize === "4x6" || nextSize === "5x7" || nextSize === "3x3") setSize(nextSize);
            }}
              className="mt-1.5 block h-10 w-full rounded-xl border border-slate-300 bg-surface px-3 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-100">
              {Object.entries(CARD_SIZES).map(([value, option]) => (
                <option key={value} value={value}>{option.label}</option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => window.print()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-btn px-4 text-sm font-semibold text-white transition hover:bg-btn-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
            <Icon name="download" size={16} />
            Print review card
          </button>
          <p className="text-xs leading-5 text-slate-500">
            Print output: {dimensions.width * 300} × {dimensions.height * 300} px at 300 DPI. The QR image is rendered at 1,200 × 1,200 px.
          </p>
        </div>

        <article id="google-review-print-card" className="mx-auto flex w-full max-w-[320px] flex-col items-center justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-center text-slate-900 shadow-lg"
          style={{ aspectRatio: `${dimensions.width} / ${dimensions.height}` }}>
          <style>{`@media print {
            @page { size: ${dimensions.width}in ${dimensions.height}in; margin: 0; }
            html, body { width: ${dimensions.width}in; height: ${dimensions.height}in; margin: 0 !important; }
            body * { visibility: hidden !important; }
            #google-review-print-card, #google-review-print-card * { visibility: visible !important; }
            #google-review-print-card {
              position: fixed !important; left: 0 !important; top: 0 !important;
              width: ${dimensions.width}in !important; height: ${dimensions.height}in !important;
              max-width: none !important; aspect-ratio: auto !important; margin: 0 !important;
              border: 0 !important; border-radius: 0 !important; box-shadow: none !important;
              -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;
            }
          }`}</style>
          <div className="w-full">
            <p className="text-[0.65rem] font-bold uppercase tracking-[0.2em] text-brand-700">Google reviews</p>
            <p className="mt-2 text-xl leading-none tracking-[0.16em] text-amber-500" aria-label="5 stars">★★★★★</p>
            <h3 className="mt-3 line-clamp-2 break-words text-lg font-bold leading-tight">{businessName.trim() || "We’d love your feedback"}</h3>
            <p className="mt-2 line-clamp-3 break-words text-xs leading-relaxed text-slate-600">{message.trim() || "Scan to share your experience with us."}</p>
          </div>
          <Image src={qrDataUrl} alt="Review QR code for printing" width={1200} height={1200} unoptimized
            className="my-3 h-auto w-[68%] max-w-56 rounded-lg" />
          <p className="text-[0.65rem] font-medium text-slate-500">Scan with your phone camera</p>
        </article>
      </div>
    </section>
  );
}

function StepCard({ number, title, description }: { number: string; title: string; description: string }) {
  return (
    <li className="flex gap-4 rounded-2xl border border-slate-200 bg-surface p-5">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">{number}</span>
      <div>
        <h3 className="font-semibold text-slate-900">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
      </div>
    </li>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  return (
    <details className="group border-b border-slate-200 py-4 last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-slate-800 marker:hidden">
        {question}
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 transition group-open:rotate-45" aria-hidden="true">+</span>
      </summary>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">{answer}</p>
    </details>
  );
}

export function ReviewLinkGenerator({
  embedded = false,
  showInAppLink = false,
  showPublicContent = false,
}: { embedded?: boolean; showInAppLink?: boolean; showPublicContent?: boolean } = {}) {
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [placeChoices, setPlaceChoices] = useState<PlaceChoice[]>([]);
  const [pendingTarget, setPendingTarget] = useState<ReviewTarget | null>(null);
  const [target, setTarget] = useState<ReviewTarget | null>(null);
  const [destination, setDestination] = useState<DestinationState>("testing");
  const [design, setDesign] = useState<QrDesign>(DEFAULT_QR_DESIGN);
  const [logo, setLogo] = useState<QrLogo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const latestTest = useRef(0);
  const reviewUrl = target?.reviewUrl ?? null;
  const contrast = qrContrast(design);
  const qrScannable = contrast === "good" || contrast === "weak";

  useEffect(() => {
    if (!reviewUrl) return;
    let cancelled = false;
    renderQrPng(reviewUrl, design, logo).then((dataUrl) => {
      if (cancelled) return;
      setQrDataUrl(dataUrl);
      setQrError(null);
    }).catch(() => {
      if (cancelled) return;
      setQrDataUrl(null);
      setQrError("We couldn’t create the QR code. Reset the design or generate the link again.");
    });

    return () => { cancelled = true; };
  }, [reviewUrl, design, logo]);

  function clearResult() {
    latestTest.current++;
    setInputError(null);
    setPlaceChoices([]);
    setPendingTarget(null);
    setTarget(null);
    setQrDataUrl(null);
    setQrError(null);
    setDownloadError(null);
    setCopyState("idle");
  }

  async function testDestination({ reviewUrl: testUrl, placeId }: ReviewTarget) {
    const test = ++latestTest.current;
    setDestination("testing");
    let outcome: DestinationState = "unavailable";
    try {
      const data = await postGeneratorApi("/api/gmb/resolve-maps-link", { testUrl });
      if (data.result === "broken") outcome = "broken";
      else if (data.result === "opens") {
        const leadsElsewhere = placeId && typeof data.placeId === "string"
          && (cidFromPlaceId(data.placeId) ?? data.placeId) !== (cidFromPlaceId(placeId) ?? placeId);
        outcome = leadsElsewhere ? "mismatch" : "opens";
      }
    } catch {
      outcome = "unavailable";
    }
    if (test === latestTest.current) setDestination(outcome);
  }

  function showResult(next: ReviewTarget) {
    clearResult();
    setTarget(next);
    void testDestination(next);
  }

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearResult();
    setIsResolving(true);
    try {
      const parsed = parseReviewInput(input);
      let placeId = parsed.kind === "listing" ? parsed.placeId : null;
      let cid = parsed.kind === "listing" ? parsed.cid : null;
      let searchQuery = parsed.kind === "search" ? parsed.query : null;
      const existingUrl = parsed.kind === "resolve" ? parsed.reviewUrl : null;

      if (parsed.kind === "resolve") {
        try {
          const data = await postGeneratorApi("/api/gmb/resolve-maps-link", { url: parsed.url });
          if (typeof data.placeId === "string") placeId = data.placeId;
          else if (typeof data.cid === "string") cid = data.cid;
          else if (typeof data.searchQuery === "string") searchQuery = data.searchQuery;
          else throw new ReviewLinkInputError("Google Maps couldn’t identify a business from that link.");
        } catch (error) {
          // An existing review link stays usable when Google can't be reached to check it.
          if (!existingUrl || !isUnavailable(error)) throw error;
          cid = cidFromGoogleUrl(new URL(parsed.url));
        }
      }

      if (placeId || cid) {
        setPendingTarget(await findTarget(placeId, cid, existingUrl));
        return;
      }
      if (existingUrl) {
        setPendingTarget({ reviewUrl: existingUrl, placeId: null, cid: null, listing: null });
        return;
      }
      if (!searchQuery) {
        throw new ReviewLinkInputError("We couldn’t find a business name to search. Enter the name and city or address.");
      }

      const searchResult = await postGeneratorApi("/api/gmb/search-places", { query: searchQuery });
      if (!Array.isArray(searchResult.places)) {
        throw new ReviewLinkInputError("Google Places returned an unexpected search result. Please try again.");
      }
      const choices = searchResult.places.filter(isPlaceChoice).filter((place) => isBusinessPlaceId(place.placeId));
      if (choices.length === 0) {
        throw new ReviewLinkInputError(
          `No businesses matched “${searchQuery}”. Add the city or street address and try again.`,
        );
      }
      setPlaceChoices(choices);
    } catch (error) {
      setInputError(error instanceof ReviewLinkInputError
        ? error.message
        : "We couldn’t complete the business lookup. Please check the input and try again.");
    } finally {
      setIsResolving(false);
    }
  }

  function handleSelectPlace(place: PlaceChoice) {
    showResult({
      reviewUrl: generateGoogleReviewLink(place.placeId),
      placeId: place.placeId,
      cid: cidFromPlaceId(place.placeId),
      listing: { name: place.name, address: place.address, category: "", status: "unknown", placeIdChanged: false },
    });
  }

  async function handleCopy() {
    if (!reviewUrl) return;
    let copied = false;
    try {
      await navigator.clipboard.writeText(reviewUrl);
      copied = true;
    } catch {
      const field = document.createElement("textarea");
      field.value = reviewUrl;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      field.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      } finally {
        field.remove();
      }
    }
    setCopyState(copied ? "copied" : "error");
  }

  async function handleDownload(format: DownloadFormat) {
    if (!reviewUrl || !qrDataUrl || !qrScannable) return;
    try {
      const blob = format === "png"
        ? new Blob([dataUrlToBytes(qrDataUrl)], { type: "image/png" })
        : format === "svg"
          ? new Blob([qrSvg(reviewUrl, design, logo)], { type: "image/svg+xml" })
          : new Blob([await renderQrPdf(reviewUrl, design, logo)], { type: "application/pdf" });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = qrFileName(target?.listing?.name ?? "", format);
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
      setDownloadError(null);
    } catch {
      setDownloadError(`We couldn’t create the ${format.toUpperCase()} download. Please try again.`);
    }
  }

  return (
    <div className={embedded ? "mx-auto max-w-5xl space-y-5" : "mx-auto max-w-5xl space-y-10"}>
      {!embedded && (
        <header className="flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              Free tool · No sign-in required
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Google Review Link &amp; QR Code Generator</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
              Make it easy for every customer to leave a Google review. Find your business on Google Maps and create a direct review link and a ready-to-print QR code.
            </p>
          </div>
          {showInAppLink && <LinkButton href="/gmb/review-link" variant="secondary" className="shrink-0">Open in app</LinkButton>}
        </header>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <InputForm value={input} error={inputError} isResolving={isResolving} placeChoices={placeChoices} target={pendingTarget}
          onConfirmTarget={() => pendingTarget && showResult(pendingTarget)}
          onRejectTarget={() => {
            clearResult();
            document.getElementById("google-review-input")?.focus();
          }}
          onSelectPlace={handleSelectPlace}
          onChange={(next) => {
            setInput(next);
            clearResult();
          }}
          onSubmit={handleGenerate} />
        <ResultPanel target={target} destination={destination} qrDataUrl={qrDataUrl} qrScannable={qrScannable} qrError={qrError}
          downloadError={downloadError} copyState={copyState} onCopy={handleCopy}
          onRetest={() => target && void testDestination(target)} onDownload={handleDownload} />
      </div>

      {target && <QrCustomizer design={design} logo={logo} onDesignChange={setDesign} onLogoChange={setLogo} />}
      {target && qrDataUrl && qrScannable && (
        <PrintableReviewCard key={target.reviewUrl} qrDataUrl={qrDataUrl} defaultName={target.listing?.name ?? ""} />
      )}

      {showPublicContent && !embedded && (
        <>
          <section aria-labelledby="how-to-title">
            <div className="mb-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Quick and simple</p>
              <h2 id="how-to-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-900">How to use the generator</h2>
            </div>
            <ol className="grid gap-3 md:grid-cols-3">
              <StepCard number="1" title="Find your Google Maps listing" description="Enter your business name and city, or paste its Google Maps link. Short links from the Share button work too." />
              <StepCard number="2" title="Confirm your business" description="Check the name and address we found, then create the link. We test that it leads to Google’s review form." />
              <StepCard number="3" title="Share the link or QR code" description="Copy the link for messages and emails, or add your logo and colours and download the QR code as PNG, SVG, or PDF." />
            </ol>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-surface px-5 py-2 sm:px-7" aria-labelledby="faq-title">
            <div className="border-b border-slate-200 py-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Good to know</p>
              <h2 id="faq-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Frequently asked questions</h2>
            </div>
            <div>
              <FaqItem question="What kind of links can I use?" answer="Paste a Google Maps link (full, shortened, or copied with the Share button), map embed code, a g.page link, an existing review link, a Place ID, or a CID. You can also type a business name and city. You always confirm the business before we create its review link." />
              <FaqItem question="How do I find my Google Place ID?" answer="Paste your business’s Google Maps link here and create the review link. Your Place ID and CID are then shown under Listing details." />
              <FaqItem question="Can I enter a Place ID directly?" answer="Yes. We check the ID and show which business it belongs to. Place IDs are case-sensitive, so copy the whole ID. IDs for street addresses or map points can’t be used, because only businesses collect reviews." />
              <FaqItem question="Do I need to sign in or provide an API key?" answer="No. Links, Place IDs, and exact business names work without an account or key. If this site has a Google Places API key set up, name searches can also list several matches and closed businesses are flagged. The key stays on the server. What you enter is sent to Google and isn’t saved by this tool." />
              <FaqItem question="Why does the link ask customers to sign in?" answer="Google only accepts reviews from people signed in to a Google Account, so it asks for a sign-in first. This is normal, and it’s also why you should open the link once yourself to check the form." />
              <FaqItem question="What are Google’s rules for asking for reviews?" answer="Ask all your customers, not only the happy ones. Don’t offer discounts, gifts, or payment for a review, don’t pressure people to write one while they’re with you, and don’t tell them what to write. Google can remove reviews that break these rules and restrict the Business Profile." />
              <FaqItem question="Will the QR code expire?" answer="The QR code contains your Google review link and doesn’t expire on its own. If Google changes or removes the business listing, the link may stop working." />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
