"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, Field, Input, Notice } from "@/components/ui";
import { Icon } from "@/components/icons";

type Result = {
  url: string;
  primaryKeyword: string;
  page: {
    title: string;
    description: string;
    h1: string;
    wordCount: number;
    titleLength: number;
    descriptionLength: number;
    titleHasKeyword: boolean;
    descriptionHasKeyword: boolean;
    bodyHasKeyword: boolean;
    metadata: {
      titleCount: number;
      descriptionCount: number;
      canonicalCount: number;
      openGraphTitleCount: number;
      openGraphDescriptionCount: number;
    };
  };
  options: { title: string; description: string }[];
};

const OPTION_NOTES = [
  "Keeps the page's main topic front and center for a clear, focused search result.",
  "Presents a different angle to help the result stand out while staying true to the page.",
  "Offers another concise variation so you can choose the wording that fits best.",
];

function lengthTone(value: number, limit: number) {
  return value > limit ? "text-red-700" : value >= limit * 0.8 ? "text-emerald-700" : "text-amber-700";
}

function CheckRow({ status, label, detail }: { status: "good" | "warn" | "bad"; label: string; detail: string }) {
  const styles = {
    good: "text-emerald-700",
    warn: "text-amber-700",
    bad: "text-red-700",
  }[status];
  const icon = status === "good" ? "check" : status === "warn" ? "alert" : "x";
  return (
    <li className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-2 px-3 py-2.5">
      <Icon name={icon} size={15} className={`mt-0.5 ${styles}`} />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        <span className="mt-0.5 block text-xs leading-5 text-slate-500">{detail}</span>
      </span>
    </li>
  );
}

type SerpDevice = "desktop" | "mobile";

function SerpPreview({ url, title, description, device }: { url: string; title: string; description: string; device: SerpDevice }) {
  const [widths, setWidths] = useState<{ key: string; title: number; description: number } | null>(null);
  const parsedUrl = new URL(url);
  const breadcrumb = `${parsedUrl.hostname}${parsedUrl.pathname === "/" ? "" : parsedUrl.pathname}`;
  const targetWidth = device === "desktop" ? 600 : 328;
  const titleFont = device === "desktop" ? "20px Arial" : "18px Arial";
  const descriptionFont = "14px Arial";
  const measurementKey = `${device}\u0000${title}\u0000${description}`;

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      if (!context) {
        setWidths(null);
        return;
      }
      context.font = titleFont;
      const titleWidth = context.measureText(title).width;
      context.font = descriptionFont;
      setWidths({ key: measurementKey, title: titleWidth, description: context.measureText(`Today › ${description}`).width });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [description, descriptionFont, measurementKey, title, titleFont]);

  const measuredWidths = widths?.key === measurementKey ? widths : null;

  const widthLabel = (label: string, width: number | undefined) => (
    <span className={width === undefined ? "text-slate-500" : width > targetWidth ? "text-amber-700" : "text-emerald-700"}>
      {label}: {width === undefined ? "pixel-width check unavailable" : `${Math.round(width)} / ${targetWidth}px${width > targetWidth ? " · may wrap or truncate" : " · fits estimate"}`}
    </span>
  );

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 sm:px-4 sm:py-3.5" style={{ maxWidth: device === "desktop" ? 632 : 360 }}>
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600" aria-hidden>
          {parsedUrl.hostname.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[13px] leading-5 text-[#202124]">{parsedUrl.hostname}</p>
          <p className="truncate text-xs leading-4 text-[#5f6368]">{breadcrumb} <span aria-hidden>⌄</span></p>
        </div>
      </div>
      <p className={`mt-2 line-clamp-2 break-words leading-6 text-[#1a0dab] ${device === "desktop" ? "text-[20px]" : "text-[18px]"}`}>{title}</p>
      <p className="mt-1 line-clamp-2 break-words text-[14px] leading-[1.55] text-[#4d5156]">
        <span className="text-[#202124]">Today&nbsp;›&nbsp;</span>{description}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-medium" aria-live="polite">
        {widthLabel("Title", measuredWidths?.title)}
        {widthLabel("Description", measuredWidths?.description)}
      </div>
    </div>
  );
}

export function MetaTagGenerator() {
  const [url, setUrl] = useState("");
  const [keyword, setKeyword] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [selected, setSelected] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [device, setDevice] = useState<SerpDevice>("desktop");

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setCopied("");
    setLoading(true);
    try {
      const response = await fetch("/api/gmb/meta-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, keyword }),
      });
      const data: unknown = await response.json();
      if (!response.ok) {
        const message = typeof data === "object" && data !== null && "message" in data && typeof data.message === "string"
          ? data.message
          : "The page couldn't be analyzed. Please try again.";
        throw new Error(message);
      }
      const next = data as Result;
      setResult(next);
      setSelected(0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The page couldn't be analyzed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1_800);
    } catch {
      setError("Clipboard access was blocked by your browser. Select and copy the text instead.");
    }
  }

  function renderCopyButton(value: string, label: string, accessibleLabel: string) {
    const isCopied = copied === label;
    return (
      <button
        type="button"
        onClick={() => copy(value, label)}
        aria-label={isCopied ? `${accessibleLabel} copied` : accessibleLabel}
        title={isCopied ? "Copied" : accessibleLabel}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
      >
        <Icon name={isCopied ? "check" : "copy"} size={15} />
      </button>
    );
  }

  const normalizedKeyword = result?.primaryKeyword.trim().toLowerCase() ?? "";
  const titleMatchesH1 = !!result?.page.h1 && result.page.title.trim().toLowerCase() === result.page.h1.trim().toLowerCase();
  const option = result?.options[selected];
  const metadataChecks = result ? [
    { label: "Title tag", count: result.page.metadata.titleCount, missing: "No title tag found.", present: "One title tag found.", duplicate: "Multiple title tags found.", missingStatus: "bad" as const },
    { label: "Meta description", count: result.page.metadata.descriptionCount, missing: "No meta description found.", present: "One meta description found.", duplicate: "Multiple meta descriptions found.", missingStatus: "warn" as const },
    { label: "Canonical URL", count: result.page.metadata.canonicalCount, missing: "No canonical link found.", present: "One canonical link found.", duplicate: "Multiple canonical links found.", missingStatus: "warn" as const },
    { label: "Open Graph title", count: result.page.metadata.openGraphTitleCount, missing: "No og:title tag found.", present: "One og:title tag found.", duplicate: "Multiple og:title tags found.", missingStatus: "warn" as const },
    { label: "Open Graph description", count: result.page.metadata.openGraphDescriptionCount, missing: "No og:description tag found.", present: "One og:description tag found.", duplicate: "Multiple og:description tags found.", missingStatus: "warn" as const },
  ] : [];

  return (
    <div data-meta-tag-page className="mx-auto max-w-4xl space-y-4 sm:space-y-5">
      <Card title="The page" description="We read the live page and its current tags, then write suggestions based on what it actually says.">
        <form onSubmit={generate} className="space-y-3.5">
          <Field label="Webpage URL">
            <div className="relative">
              <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <Input
                type="url"
                required
                maxLength={2048}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.com/your-page"
                className="h-10 pl-9"
              />
            </div>
          </Field>
          <p className="-mt-1 text-xs leading-5 text-slate-500">Enter a public webpage. We’ll inspect its title, description, headings, and visible content.</p>
          <Field label="What it should be found for (optional)">
            <Input
              maxLength={120}
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="e.g. emergency plumber Leeds"
              className="h-10"
            />
          </Field>
          <Button type="submit" disabled={loading} className="h-10 w-full gap-2 font-semibold">
            {loading
              ? <><span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />Reading your page…</>
              : <><Icon name="sparkle" size={16} />Write My Meta Tags</>}
          </Button>
        </form>
        {error && <div className="mt-4"><Notice tone="red">{error}</Notice></div>}
      </Card>

      {loading && (
        <div className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-700" role="status" aria-live="polite">
          <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
          Fetching the page, checking its current tags, and writing three options…
        </div>
      )}

      {result && !loading && (
        <>
          <Card title="What the page has now" description={`Extracted from ${result.url}`}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 rounded-xl border border-line bg-surface-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Title</p>
                  <span className="shrink-0 text-xs tabular-nums text-slate-500">{result.page.titleLength} characters</span>
                </div>
                <p className="mt-2 break-words text-sm leading-6 text-slate-800">{result.page.title || "No title tag found."}</p>
              </div>
              <div className="min-w-0 rounded-xl border border-line bg-surface-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Meta description</p>
                  <span className="shrink-0 text-xs tabular-nums text-slate-500">{result.page.descriptionLength} characters</span>
                </div>
                <p className="mt-2 break-words text-sm leading-6 text-slate-800">{result.page.description || "No meta description found."}</p>
              </div>
            </div>
          </Card>

          <Card title="Metadata validation" description="Checks for missing and duplicate page-level search and social tags.">
            <ul className="grid gap-2 sm:grid-cols-2">
              {metadataChecks.map((check) => {
                const status = check.count === 0 ? check.missingStatus : check.count > 1 ? "bad" : "good";
                const detail = check.count === 0 ? check.missing : check.count > 1 ? check.duplicate : check.present;
                return <CheckRow key={check.label} status={status} label={check.label} detail={detail} />;
              })}
            </ul>
          </Card>

          <Card title="What we checked" description={`SEO checks for “${result.primaryKeyword}”.`}>
            <ul className="grid gap-2 sm:grid-cols-2">
              <CheckRow
                status={result.page.titleLength === 0 ? "bad" : result.page.titleLength <= 60 ? "good" : "bad"}
                label="Title length"
                detail={result.page.titleLength === 0 ? "No title tag found." : `${result.page.titleLength} characters; aim for 60 or fewer.`}
              />
              <CheckRow
                status={result.page.descriptionLength === 0 ? "warn" : result.page.descriptionLength <= 158 ? "good" : "bad"}
                label="Description length"
                detail={result.page.descriptionLength === 0 ? "No meta description found." : `${result.page.descriptionLength} characters; aim for 158 or fewer.`}
              />
              <CheckRow
                status={result.page.titleHasKeyword ? "good" : "warn"}
                label="Keyword in title"
                detail={result.page.titleHasKeyword ? `“${result.primaryKeyword}” appears in the title.` : "The primary keyword is not in the existing title."}
              />
              <CheckRow
                status={result.page.descriptionHasKeyword ? "good" : "warn"}
                label="Keyword in description"
                detail={result.page.descriptionHasKeyword ? "The primary keyword appears in the existing description." : "The primary keyword is not in the existing description."}
              />
              <CheckRow
                status={result.page.bodyHasKeyword ? "good" : "warn"}
                label="Keyword in page content"
                detail={result.page.bodyHasKeyword ? "The primary keyword appears in the visible page text." : "The primary keyword was not found in the visible page text."}
              />
              <CheckRow
                status={!result.page.h1 ? "warn" : titleMatchesH1 ? "warn" : "good"}
                label="Title vs. page heading"
                detail={!result.page.h1
                  ? "No H1 heading was found to compare."
                  : titleMatchesH1
                    ? "The title repeats the page’s main heading; consider a more distinct title."
                    : "The title and H1 are distinct."}
              />
              <CheckRow
                status={result.page.wordCount < 100 ? "bad" : result.page.wordCount < 300 ? "warn" : "good"}
                label="Page content depth"
                detail={result.page.wordCount < 100
                  ? `Only ${result.page.wordCount} readable words were found; the page may be thin.`
                  : `${result.page.wordCount.toLocaleString()} readable words extracted from the page.`}
              />
            </ul>
          </Card>

          <section aria-labelledby="suggestions-heading" className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2 px-1">
              <div>
                <h2 id="suggestions-heading" className="text-lg font-semibold text-slate-900">Three SEO suggestions</h2>
                <p className="mt-0.5 text-sm text-slate-500">Select the option you prefer. Each preview updates to match its tags.</p>
              </div>
              <Badge tone="blue">{result.options.length} options</Badge>
            </div>
            <div className="flex w-fit rounded-xl border border-line bg-surface-2 p-1" role="group" aria-label="SERP preview device">
              {(["desktop", "mobile"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={device === value}
                  onClick={() => setDevice(value)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${device === value ? "bg-white text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
                >
                  {value}
                </button>
              ))}
            </div>

            {result.options.map((item, index) => {
              const active = selected === index;
              const titleCopyKey = `option-${index}-title`;
              const descriptionCopyKey = `option-${index}-description`;
              const combinedCopyKey = `option-${index}-both`;
              return (
                <article
                  key={`${item.title}-${index}`}
                  className={`rounded-2xl border bg-surface p-3.5 shadow-[var(--pgx-card-shadow)] transition-colors sm:p-4 ${
                    active ? "border-brand-500 ring-2 ring-brand-100" : "border-[var(--pgx-card-border)]"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <label className="flex min-w-0 cursor-pointer items-start gap-2.5">
                      <input
                        type="radio"
                        name="preferred-option"
                        checked={active}
                        onChange={() => setSelected(index)}
                        className="mt-0.5"
                        aria-label={`Select option ${index + 1}`}
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">Option {index + 1}</span>
                        <span className="mt-0.5 block text-xs leading-5 text-slate-500">{OPTION_NOTES[index] ?? OPTION_NOTES[2]}</span>
                      </span>
                    </label>
                    {active && <Badge tone="blue">Selected</Badge>}
                  </div>

                  <div className="mt-3.5">
                    <SerpPreview url={result.url} title={item.title} description={item.description} device={device} />
                  </div>

                  <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
                    <div className="min-w-0 rounded-xl border border-line px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-700">Title</p>
                        {renderCopyButton(item.title, titleCopyKey, `Copy title for option ${index + 1}`)}
                      </div>
                      <p className="break-words text-sm leading-5 text-slate-800">{item.title}</p>
                      <p className={`mt-1 text-xs font-medium tabular-nums ${lengthTone(item.title.length, 60)}`}>{item.title.length} / 60 characters</p>
                    </div>
                    <div className="min-w-0 rounded-xl border border-line px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-700">Description</p>
                        {renderCopyButton(item.description, descriptionCopyKey, `Copy description for option ${index + 1}`)}
                      </div>
                      <p className="break-words text-sm leading-5 text-slate-800">{item.description}</p>
                      <p className={`mt-1 text-xs font-medium tabular-nums ${lengthTone(item.description.length, 158)}`}>{item.description.length} / 158 characters</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <p className="text-xs text-slate-500">Keyword: <span className="font-medium text-slate-700">{normalizedKeyword}</span></p>
                    <Button
                      type="button"
                      variant={active ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => {
                        setSelected(index);
                        void copy(`${item.title}\n${item.description}`, combinedCopyKey);
                      }}
                    >
                      <Icon name={copied === combinedCopyKey ? "check" : "copy"} size={14} />
                      {copied === combinedCopyKey ? "Copied" : "Copy this option"}
                    </Button>
                  </div>
                </article>
              );
            })}
          </section>
          {option && <p className="px-1 text-xs leading-5 text-slate-500">Google may rewrite titles and descriptions in search results. These previews are an estimate of how the selected tags could appear.</p>}
        </>
      )}
    </div>
  );
}
