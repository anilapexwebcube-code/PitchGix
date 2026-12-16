"use client";

import QRCode from "qrcode";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { Icon } from "@/components/icons";
import {
  generateGoogleReviewLink,
  isGooglePlaceId,
  isGoogleMapsShortUrl,
  isGoogleMapsUrl,
  placeIdFromGoogleUrl,
  ReviewLinkInputError,
  searchQueryFromGoogleMapsUrl,
} from "@/lib/gmb/review-link";

type PlaceChoice = { placeId: string; name: string; address: string };

type InputFormProps = {
  value: string;
  error: string | null;
  isResolving: boolean;
  placeChoices: PlaceChoice[];
  onChange: (value: string) => void;
  onSelectPlace: (place: PlaceChoice) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

function InputForm({ value, error, isResolving, placeChoices, onChange, onSelectPlace, onSubmit }: InputFormProps) {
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
      <form onSubmit={onSubmit}>
        <label htmlFor="google-review-input" className="mb-2 block text-sm font-medium text-slate-700">
          Google Place ID, Maps URL, review link, or business name
        </label>
        <textarea
          id="google-review-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={isResolving}
          placeholder="Maps URL, Place ID, or business name and city"
          rows={3}
          autoComplete="url"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "review-input-error review-input-help" : "review-input-help"}
          className="block w-full resize-y rounded-xl border border-slate-300 bg-surface px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-3 focus:ring-brand-100"
        />
        <p id="review-input-help" className="mt-2 text-xs leading-5 text-slate-500">
          Place IDs are accepted directly. Business names and addresses are searched with Google Places; select the matching listing before we create its review link.
        </p>
        {error && (
          <p id="review-input-error" role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <Icon name="alert" size={17} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}
        {placeChoices.length > 0 && (
          <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/50 p-3" aria-label="Choose the matching business">
            <p className="mb-2 text-sm font-semibold text-slate-800">Choose the correct business</p>
            <ul className="space-y-2">
              {placeChoices.map((place) => (
                <li key={place.placeId}>
                  <button
                    type="button"
                    onClick={() => onSelectPlace(place)}
                    className="flex w-full flex-col items-start rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left transition hover:border-brand-400 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
                  >
                    <span className="font-medium text-slate-900">{place.name}</span>
                    <span className="mt-0.5 text-sm text-slate-600">{place.address}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <button
          type="submit"
          disabled={isResolving}
          className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-btn px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-btn-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
        >
          <Icon name="qr" size={17} />
          {isResolving ? "Finding your business…" : "Generate review link"}
        </button>
      </form>
      <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
        <Icon name="shield" size={15} className="text-emerald-600" />
        Business search uses Google’s API key on the server; it isn’t exposed in your browser.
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
    );
  }
  return data;
}

type ResultPanelProps = {
  reviewUrl: string | null;
  qrDataUrl: string | null;
  qrLoading: boolean;
  qrError: string | null;
  downloadError: string | null;
  copyState: "idle" | "copied" | "error";
  onCopy: () => void;
  onDownload: () => void;
};

function ResultPanel({ reviewUrl, qrDataUrl, qrLoading, qrError, downloadError, copyState, onCopy, onDownload }: ResultPanelProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm sm:p-6" aria-labelledby="result-title" aria-live="polite">
      <div className="mb-5 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
          <Icon name="check" size={19} />
        </span>
        <div>
          <h2 id="result-title" className="font-semibold text-slate-900">Your review link</h2>
          <p className="text-sm text-slate-500">Ready to share with your customers</p>
        </div>
      </div>

      {reviewUrl ? (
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
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 text-sm font-medium text-white transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500">
              <Icon name="arrowRight" size={16} />
              Test Link
            </a>
          </div>
          {copyState === "error" && (
            <p role="status" className="mt-2 text-xs text-red-700">
              Clipboard access was blocked. Select the link above and copy it manually.
            </p>
          )}

          <div className="mt-6 border-t border-slate-200 pt-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Scan to leave a review</h3>
                <p className="mt-0.5 text-xs text-slate-500">Print it or add it to your counter</p>
              </div>
              {qrDataUrl && (
                <button type="button" onClick={onDownload}
                  className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
                  <Icon name="download" size={15} />
                  Download QR Code (PNG)
                </button>
              )}
            </div>
            {downloadError && <p role="status" className="mb-3 text-xs text-red-700">{downloadError}</p>}
            <div className="grid min-h-52 place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
              {qrDataUrl ? (
                <Image src={qrDataUrl} alt="QR code that opens this Google review link" width={192} height={192} unoptimized className="size-48 rounded-lg bg-white p-2" />
              ) : qrLoading ? (
                <p className="text-sm text-slate-500">Creating your QR code…</p>
              ) : qrError ? (
                <p role="alert" className="max-w-xs text-center text-sm text-red-700">{qrError}</p>
              ) : (
                <div className="max-w-xs text-center">
                  <span className="mx-auto mb-2 grid size-10 place-items-center rounded-xl bg-white text-slate-400 shadow-sm">
                    <Icon name="qr" size={21} />
                  </span>
                  <p className="text-sm text-slate-500">Your QR code will appear here after you generate a link.</p>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="grid min-h-72 place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <div className="max-w-xs">
            <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-white text-slate-400 shadow-sm">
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

function PrintableReviewCard({ qrDataUrl }: { qrDataUrl: string }) {
  const [businessName, setBusinessName] = useState("");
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

export function ReviewLinkGenerator() {
  const [input, setInput] = useState("");
  const [reviewUrl, setReviewUrl] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [qrAttempt, setQrAttempt] = useState(0);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [isResolving, setIsResolving] = useState(false);
  const [placeChoices, setPlaceChoices] = useState<PlaceChoice[]>([]);

  useEffect(() => {
    if (!reviewUrl) return;
    let cancelled = false;
    QRCode.toDataURL(reviewUrl, {
      errorCorrectionLevel: "H",
      margin: 2,
      width: 1200,
      color: { dark: "#102a1c", light: "#ffffff" },
    }).then((dataUrl) => {
      if (!cancelled) setQrDataUrl(dataUrl);
    }).catch(() => {
      if (!cancelled) setQrError("We couldn’t create the QR code. Please generate the link again.");
    }).finally(() => {
      if (!cancelled) setQrLoading(false);
    });

    return () => { cancelled = true; };
  }, [reviewUrl, qrAttempt]);

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInputError(null);
    setDownloadError(null);
    setCopyState("idle");
    setPlaceChoices([]);
    setReviewUrl(null);
    setQrDataUrl(null);
    setQrError(null);
    setQrLoading(false);
    setIsResolving(true);
    try {
      let placeId: string | null = null;
      let searchQuery: string | null = null;
      const value = input.trim();

      if (isGooglePlaceId(value)) {
        placeId = value;
      } else if (isGoogleMapsShortUrl(value)) {
        const data = await postGeneratorApi("/api/gmb/resolve-maps-link", { url: value });
        if (typeof data.placeId === "string") {
          placeId = data.placeId;
        } else if (typeof data.searchQuery === "string") {
          searchQuery = data.searchQuery;
        } else {
          throw new ReviewLinkInputError("Google Maps couldn’t identify a business from that short link.");
        }
      } else {
        let url: URL | null = null;
        try {
          url = new URL(value);
        } catch {
          url = null;
        }

        if (url && isGoogleMapsUrl(url)) {
          placeId = placeIdFromGoogleUrl(url);
          if (!placeId) {
            const data = await postGeneratorApi("/api/gmb/resolve-maps-link", { url: value });
            if (typeof data.placeId === "string") {
              placeId = data.placeId;
            } else if (typeof data.searchQuery === "string") {
              searchQuery = data.searchQuery;
            } else {
              searchQuery = searchQueryFromGoogleMapsUrl(url);
            }
          }
          if (!placeId && !searchQuery) {
            throw new ReviewLinkInputError(
              "This Maps URL doesn’t include a Place ID or business name. Enter the business name and city to search for it.",
            );
          }
        } else if (url) {
          const nextReviewUrl = generateGoogleReviewLink(value);
          setReviewUrl(nextReviewUrl);
          setQrDataUrl(null);
          setQrError(null);
          setQrLoading(true);
          setQrAttempt((attempt) => attempt + 1);
          return;
        } else {
          searchQuery = value;
        }
      }

      if (placeId) {
        const nextReviewUrl = generateGoogleReviewLink(placeId);
        setReviewUrl(nextReviewUrl);
        setQrDataUrl(null);
        setQrError(null);
        setQrLoading(true);
        setQrAttempt((attempt) => attempt + 1);
        return;
      }

      if (!searchQuery) {
        throw new ReviewLinkInputError("We couldn’t find a business name to search. Enter the name and city or address.");
      }
      const searchResult = await postGeneratorApi("/api/gmb/search-places", { query: searchQuery });
      if (!Array.isArray(searchResult.places)) {
        throw new ReviewLinkInputError("Google Places returned an unexpected search result. Please try again.");
      }
      const choices = searchResult.places.filter(isPlaceChoice);
      if (choices.length === 0) {
        throw new ReviewLinkInputError(
          `No businesses matched “${searchQuery}”. Add the city or street address and try again.`,
        );
      }
      setPlaceChoices(choices);
      setInputError(null);
      return;
    } catch (error) {
      setReviewUrl(null);
      setPlaceChoices([]);
      setQrDataUrl(null);
      setQrError(null);
      setQrLoading(false);
      setInputError(error instanceof ReviewLinkInputError
        ? error.message
        : "We couldn’t complete the business lookup. Please check the input and try again.");
    } finally {
      setIsResolving(false);
    }
  }

  function handleSelectPlace(place: PlaceChoice) {
    try {
      const nextReviewUrl = generateGoogleReviewLink(place.placeId);
      setReviewUrl(nextReviewUrl);
      setPlaceChoices([]);
      setInputError(null);
      setQrDataUrl(null);
      setQrError(null);
      setQrLoading(true);
      setQrAttempt((attempt) => attempt + 1);
    } catch (error) {
      setInputError(error instanceof ReviewLinkInputError
        ? error.message
        : "We couldn’t create a review link for the selected business.");
    }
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

  function handleDownload() {
    if (!qrDataUrl) return;
    try {
      const base64 = qrDataUrl.slice(qrDataUrl.indexOf(",") + 1);
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
      const objectUrl = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = "google-review-qr-code.png";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
      setDownloadError(null);
    } catch {
      setDownloadError("We couldn’t start the PNG download. Please try again.");
    }
  }

  return (
    <div className="space-y-12">
      <header className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-9 text-white sm:px-10 sm:py-12">
        <div className="pointer-events-none absolute -right-10 -top-20 size-64 rounded-full bg-brand-600/25 blur-3xl" aria-hidden="true" />
        <div className="relative max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            Free tool · No sign-in required
          </span>
          <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">Google Review Link &amp; QR Code Generator</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
            Make it easy for happy customers to leave a Google review. Find your business on Google Maps and create a direct review link and a ready-to-print QR code.
          </p>
        </div>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <InputForm value={input} error={inputError} isResolving={isResolving} placeChoices={placeChoices} onSelectPlace={handleSelectPlace} onChange={(next) => {
          setInput(next);
          setInputError(null);
          setPlaceChoices([]);
          setReviewUrl(null);
          setQrDataUrl(null);
          setQrError(null);
          setDownloadError(null);
          setQrLoading(false);
          setCopyState("idle");
        }} onSubmit={handleGenerate} />
        <ResultPanel reviewUrl={reviewUrl} qrDataUrl={qrDataUrl} qrLoading={qrLoading} qrError={qrError}
          downloadError={downloadError} copyState={copyState} onCopy={handleCopy} onDownload={handleDownload} />
      </div>

      {reviewUrl && qrDataUrl && <PrintableReviewCard key={reviewUrl} qrDataUrl={qrDataUrl} />}

      <section aria-labelledby="how-to-title">
        <div className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Quick and simple</p>
          <h2 id="how-to-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-900">How to use the generator</h2>
        </div>
        <ol className="grid gap-3 md:grid-cols-3">
          <StepCard number="1" title="Find your Google Maps listing" description="Enter your business name and city, or paste its full Google Maps URL." />
          <StepCard number="2" title="Generate your review link" description="Select the matching business from Google Places, then share its review link." />
          <StepCard number="3" title="Share the link or QR code" description="Copy the link for messages and emails, or download the PNG QR code to print and display in your business." />
        </ol>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-surface px-5 py-2 sm:px-7" aria-labelledby="faq-title">
        <div className="border-b border-slate-200 py-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Good to know</p>
          <h2 id="faq-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Frequently asked questions</h2>
        </div>
        <div>
          <FaqItem question="What kind of links can I use?" answer="Paste a Google Place ID, Google Maps listing URL, supported Google Maps short link, direct g.page review link, or a business name and city. Business names are searched in Google Places, and you choose the correct listing before we create its review link." />
          <FaqItem question="How do I find my Google Place ID?" answer="Open Google Maps, search for your business, and copy its listing URL. If the URL doesn’t contain a Place ID, this tool can search by the business name and city and show matching businesses for you to select." />
          <FaqItem question="Can I enter a Place ID directly?" answer="Yes. Paste the Google Place ID to create a direct review link. Business names and addresses are searched in Google Places instead, so they’re never used as Place IDs." />
          <FaqItem question="Do I need to sign in or provide an API key?" answer="You don’t need an account. Existing Google review links and Maps URLs containing a Place ID work without a Places API key. Business-name search uses a server-side Google API key configured in Settings or GOOGLE_MAPS_API_KEY; the key is never sent to your browser. The search query is sent to Google Places and isn’t saved by this tool." />
          <FaqItem question="Will the QR code expire?" answer="The QR code contains your Google review link and doesn’t expire on its own. If Google changes or removes the business listing, the link may stop working." />
        </div>
      </section>
    </div>
  );
}
