"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Field, Input, Notice } from "@/components/ui";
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

type Status = "good" | "warn" | "bad";
type Check = { status: Status; label: string; detail: string };

const STATUS_STYLE: Record<Status, { icon: "check" | "alert" | "x"; dot: string; text: string }> = {
  good: { icon: "check", dot: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300", text: "Passed" },
  warn: { icon: "alert", dot: "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300", text: "Worth a look" },
  bad: { icon: "x", dot: "bg-red-50 text-red-700 dark:bg-red-400/10 dark:text-red-300", text: "Fix this" },
};

function CheckRow({ status, label, detail }: Check) {
  const style = STATUS_STYLE[status];
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${style.dot}`} aria-label={style.text}>
        <Icon name={style.icon} size={13} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        <span className="mt-0.5 block text-xs leading-5 text-slate-500">{detail}</span>
      </span>
    </li>
  );
}

/** Characters against Google's usual limit, as a bar: short is amber, the sweet spot green, too long red. */
function LengthMeter({ value, limit }: { value: number; limit: number }) {
  const over = value > limit;
  const good = !over && value >= limit * 0.7;
  return (
    <div className="mt-2 flex items-center gap-2.5">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <span className={`block h-full rounded-full transition-all ${over ? "bg-red-500" : good ? "bg-emerald-500" : "bg-amber-400"}`}
          style={{ width: `${Math.min(100, (value / limit) * 100)}%` }} />
      </span>
      <span className={`shrink-0 text-xs font-medium tabular-nums ${lengthTone(value, limit)}`}>{value} / {limit}</span>
    </div>
  );
}

/** Score ring: how many checks passed (a warning counts half). */
function ScoreRing({ checks }: { checks: Check[] }) {
  const score = checks.length ? Math.round((checks.reduce((n, c) => n + (c.status === "good" ? 1 : c.status === "warn" ? 0.5 : 0), 0) / checks.length) * 100) : 0;
  const tone = score >= 80 ? "text-emerald-500" : score >= 55 ? "text-amber-500" : "text-red-500";
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-16 shrink-0 place-items-center" role="img" aria-label={`Page score ${score} out of 100`}>
      <svg viewBox="0 0 52 52" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="5" className="stroke-slate-100" />
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="5" strokeLinecap="round" stroke="currentColor"
          strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} className={`${tone} transition-all duration-700`} />
      </svg>
      <span className="text-lg font-semibold tabular-nums text-slate-900">{score}</span>
    </div>
  );
}

const escapeAttr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const asHtml = (title: string, description: string) =>
  `<title>${escapeAttr(title)}</title>\n<meta name="description" content="${escapeAttr(description)}">`;

type SerpDevice = "desktop" | "mobile";

function SerpPreview({ url, title, description, device }: { url: string; title: string; description: string; device: SerpDevice }) {
  const [widths, setWidths] = useState<{ key: string; title: number; description: number } | null>(null);
  const parsedUrl = new URL(url);
  const breadcrumb = `${parsedUrl.hostname}${parsedUrl.pathname === "/" ? "" : parsedUrl.pathname}`;
  const targetWidth = device === "desktop" ? 600 : 328;
  // Google shows the description on about two lines on desktop and three on mobile.
  const descriptionTarget = device === "desktop" ? 990 : 900;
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

  const widthLabel = (label: string, width: number | undefined, target: number) => (
    <span className={width === undefined ? "text-slate-500" : width > target ? "text-amber-700" : "text-emerald-700"}>
      {label}: {width === undefined ? "pixel-width check unavailable" : `${Math.round(width)} / ${target}px${width > target ? " · may be cut short" : " · fits"}`}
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
        {widthLabel("Title", measuredWidths?.title, targetWidth)}
        {widthLabel("Description", measuredWidths?.description, descriptionTarget)}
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
      const data: unknown = await response.json().catch(() => null);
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
      setError(cause instanceof TypeError ? "We couldn’t reach the server. Check your connection and try again." : cause instanceof Error ? cause.message : "The page couldn't be analyzed. Please try again.");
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

  function copyButton(value: string, label: string, children: string) {
    const done = copied === label;
    return (
      <button type="button" onClick={() => copy(value, label)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500">
        <Icon name={done ? "check" : "copy"} size={13} />{done ? "Copied" : children}
      </button>
    );
  }

  const titleMatchesH1 = !!result?.page.h1 && result.page.title.trim().toLowerCase() === result.page.h1.trim().toLowerCase();
  const option = result?.options[selected];

  const snippetChecks: Check[] = result ? [
    {
      status: result.page.titleLength === 0 ? "bad" : result.page.titleLength <= 60 ? "good" : "bad",
      label: "Title length",
      detail: result.page.titleLength === 0 ? "No title tag found." : `${result.page.titleLength} characters; aim for 60 or fewer.`,
    },
    {
      status: result.page.descriptionLength === 0 ? "warn" : result.page.descriptionLength <= 158 ? "good" : "bad",
      label: "Description length",
      detail: result.page.descriptionLength === 0 ? "No meta description found." : `${result.page.descriptionLength} characters; aim for 158 or fewer.`,
    },
    {
      status: result.page.titleHasKeyword ? "good" : "warn",
      label: "Keyword in title",
      detail: result.page.titleHasKeyword ? `“${result.primaryKeyword}” appears in the title.` : "The keyword is not in the current title.",
    },
    {
      status: result.page.descriptionHasKeyword ? "good" : "warn",
      label: "Keyword in description",
      detail: result.page.descriptionHasKeyword ? "The keyword appears in the current description." : "The keyword is not in the current description.",
    },
    {
      status: result.page.bodyHasKeyword ? "good" : "warn",
      label: "Keyword in page content",
      detail: result.page.bodyHasKeyword ? "The keyword appears in the visible page text." : "The keyword was not found in the visible page text.",
    },
    {
      status: !result.page.h1 ? "warn" : titleMatchesH1 ? "warn" : "good",
      label: "Title vs. page heading",
      detail: !result.page.h1 ? "No H1 heading was found to compare." : titleMatchesH1 ? "The title repeats the main heading; a distinct title can win more clicks." : "The title and H1 are distinct.",
    },
    {
      status: result.page.wordCount < 100 ? "bad" : result.page.wordCount < 300 ? "warn" : "good",
      label: "Content depth",
      detail: result.page.wordCount < 100 ? `Only ${result.page.wordCount} readable words; the page may be thin.` : `${result.page.wordCount.toLocaleString()} readable words on the page.`,
    },
  ] : [];
  const tagChecks: Check[] = result ? ([
    ["Title tag", result.page.metadata.titleCount, "bad"],
    ["Meta description", result.page.metadata.descriptionCount, "warn"],
    ["Canonical URL", result.page.metadata.canonicalCount, "warn"],
    ["Open Graph title", result.page.metadata.openGraphTitleCount, "warn"],
    ["Open Graph description", result.page.metadata.openGraphDescriptionCount, "warn"],
  ] as const).map(([label, count, missing]) => ({
    status: count === 0 ? missing : count > 1 ? "bad" : "good",
    label,
    detail: count === 0 ? "Missing on the page." : count > 1 ? `${count} found; keep exactly one.` : "Exactly one found.",
  })) : [];
  const allChecks = [...snippetChecks, ...tagChecks];
  const toFix = allChecks.filter((c) => c.status !== "good").length;
  const parsed = result ? new URL(result.url) : null;

  return (
    <div className="@container mx-auto max-w-6xl space-y-4 sm:space-y-5">
      <section className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)] sm:p-6">
        <form onSubmit={generate} className="grid items-end gap-3 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,15rem)_auto]">
          <Field label="Page to improve">
            <div className="relative">
              <Icon name="external" size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <Input type="url" required maxLength={2048} value={url} onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.com/your-page" className="h-12 pl-10 text-[15px]" />
            </div>
          </Field>
          <Field label="Keyword (optional)">
            <Input maxLength={120} value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="e.g. seo agency jaipur" className="h-12 text-[15px]" />
          </Field>
          <Button type="submit" disabled={loading} className="h-12 gap-2 px-6 text-[15px] font-semibold">
            {loading
              ? <><span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />Reading…</>
              : <><Icon name="sparkle" size={16} />Write meta tags</>}
          </Button>
        </form>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
          <Icon name="shield" size={13} className="text-emerald-600" />
          We read the live public page and its current tags, then write three title and description options from what it actually says.
        </p>
        {error && <div className="mt-4"><Notice tone="red">{error}</Notice></div>}
      </section>

      {loading && (
        <div className="space-y-4" role="status" aria-live="polite">
          <div className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-5 py-4 text-sm font-medium text-brand-700 dark:border-brand-400/30">
            <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
            Reading the page, checking its tags and writing three options…
          </div>
          <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_20rem]" aria-hidden="true">
            <div className="h-72 animate-pulse rounded-2xl bg-surface-2" />
            <div className="h-72 animate-pulse rounded-2xl bg-surface-2" />
          </div>
        </div>
      )}

      {!result && !loading && (
        <div className="grid gap-3 @2xl:grid-cols-3">
          {[
            ["search", "Reads the real page", "Title, description, headings and visible text, straight from the live URL."],
            ["sparkle", "Three ready options", "Each fits Google’s length limits and stays true to what the page says."],
            ["eye", "See it on Google", "Desktop and mobile previews with a pixel-width check before you copy."],
          ].map(([icon, title, text]) => (
            <div key={title} className="flex gap-3 rounded-2xl border border-dashed border-line p-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={icon as "search"} size={16} /></span>
              <span>
                <span className="block text-sm font-semibold text-slate-800">{title}</span>
                <span className="mt-0.5 block text-xs leading-5 text-slate-500">{text}</span>
              </span>
            </div>
          ))}
        </div>
      )}

      {result && !loading && parsed && (
        <>
          <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-[var(--pgx-card-border)] bg-surface px-5 py-4 shadow-[var(--pgx-card-shadow)]">
            <ScoreRing checks={allChecks} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Page score</p>
              <a href={result.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 flex min-w-0 items-center gap-1 font-semibold text-slate-900 hover:text-brand-700">
                <span className="truncate">{parsed.hostname}{parsed.pathname === "/" ? "" : parsed.pathname}</span><Icon name="external" size={13} className="shrink-0" />
              </a>
              <p className="mt-0.5 text-xs text-slate-500">
                {toFix ? `${toFix} of ${allChecks.length} checks need attention` : `All ${allChecks.length} checks passed`} · keyword <span className="font-medium text-slate-700">“{result.primaryKeyword}”</span>
              </p>
            </div>
          </section>

          <div className="grid items-start gap-4 sm:gap-5 @4xl:grid-cols-[minmax(0,1fr)_20rem] @6xl:grid-cols-[minmax(0,1fr)_23rem]">
            <section aria-labelledby="suggestions-heading" className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <h2 id="suggestions-heading" className="text-[15px] font-semibold text-slate-900">Your new meta tags</h2>
                  <p className="mt-0.5 text-[13px] text-slate-500">Three options. Pick one, check the preview, copy it.</p>
                </div>
                <div className="flex rounded-xl border border-line bg-surface-2 p-1" role="group" aria-label="Preview device">
                  {(["desktop", "mobile"] as const).map((value) => (
                    <button key={value} type="button" aria-pressed={device === value} onClick={() => setDevice(value)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${device === value ? "bg-surface text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
                      {value}
                    </button>
                  ))}
                </div>
              </header>

              <div className="p-5">
                <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-line bg-surface-2 p-1" role="tablist" aria-label="Options">
                  {result.options.map((item, index) => (
                    <button key={`${item.title}-${index}`} type="button" role="tab" aria-selected={selected === index} onClick={() => setSelected(index)}
                      className={`rounded-lg px-2 py-2 text-sm font-semibold transition-colors ${selected === index ? "bg-surface text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
                      Option {index + 1}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-slate-500">{OPTION_NOTES[selected] ?? OPTION_NOTES[2]}</p>

                {option && (
                  <div className="mt-4 space-y-4" role="tabpanel">
                    <div className="rounded-2xl bg-slate-50 p-3 sm:p-4 dark:bg-slate-900/40">
                      <SerpPreview url={result.url} title={option.title} description={option.description} device={device} />
                    </div>

                    <div className="rounded-xl border border-line p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Title</p>
                        {copyButton(option.title, `t${selected}`, "Copy")}
                      </div>
                      <p className="mt-1 break-words text-[15px] font-medium leading-6 text-slate-900">{option.title}</p>
                      <LengthMeter value={option.title.length} limit={60} />
                    </div>
                    <div className="rounded-xl border border-line p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Meta description</p>
                        {copyButton(option.description, `d${selected}`, "Copy")}
                      </div>
                      <p className="mt-1 break-words text-sm leading-6 text-slate-800">{option.description}</p>
                      <LengthMeter value={option.description.length} limit={158} />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button type="button" className="gap-2" onClick={() => void copy(asHtml(option.title, option.description), `h${selected}`)}>
                        <Icon name={copied === `h${selected}` ? "check" : "copy"} size={15} />{copied === `h${selected}` ? "HTML copied" : "Copy as HTML"}
                      </Button>
                      <Button type="button" variant="secondary" className="gap-2" onClick={() => void copy(`${option.title}\n${option.description}`, `b${selected}`)}>
                        <Icon name={copied === `b${selected}` ? "check" : "copy"} size={15} />{copied === `b${selected}` ? "Copied" : "Copy both"}
                      </Button>
                    </div>

                    <details className="group rounded-xl border border-line">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                        Compare with the current tags
                        <span className="text-xs font-medium text-brand-700 group-open:hidden">Show</span>
                        <span className="hidden text-xs font-medium text-slate-500 group-open:inline">Hide</span>
                      </summary>
                      <div className="grid gap-3 border-t border-line p-4 @2xl:grid-cols-2">
                        {[
                          ["Current title", result.page.title || "No title tag found.", result.page.titleLength, option.title],
                          ["Current description", result.page.description || "No meta description found.", result.page.descriptionLength, option.description],
                        ].map(([label, now, length]) => (
                          <div key={label as string} className="min-w-0 rounded-lg bg-surface-2 p-3">
                            <p className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">{label}<span className="font-normal tabular-nums">{length} chars</span></p>
                            <p className="mt-1 break-words text-sm leading-6 text-slate-700">{now}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>
                )}
              </div>
            </section>

            <div className="space-y-4 sm:space-y-5">
              <Card title="Search snippet checks" description="The current page, before your new tags." padded={false}>
                <ul className="divide-y divide-line">{snippetChecks.map((check) => <CheckRow key={check.label} {...check} />)}</ul>
              </Card>
              <Card title="Tags on the page" description="Missing or duplicate search and social tags." padded={false}>
                <ul className="divide-y divide-line">{tagChecks.map((check) => <CheckRow key={check.label} {...check} />)}</ul>
              </Card>
            </div>
          </div>
          <p className="px-1 text-xs leading-5 text-slate-500">Google may rewrite titles and descriptions in its results. The previews estimate how the selected tags could appear.</p>
        </>
      )}
    </div>
  );
}
