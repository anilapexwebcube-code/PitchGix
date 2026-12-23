"use client";
// The links to share: Google's review box, the request page, and a QR code for either of them.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Button, Card, Notice, buttonClass, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { DEFAULT_QR_DESIGN, qrSvg } from "@/lib/gmb/qr-design";
import { renderQrPng } from "@/components/gmb/qr-designer";
import { copyText } from "@/components/gmb/reviews/shared";

function LinkRow({ title, hint, url }: { title: string; hint: string; url: string }) {
  return (
    <div>
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      <p className="mt-0.5 text-xs leading-5 text-slate-500">{hint}</p>
      <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-line bg-surface-2 p-1.5 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700" title={url}>{url.replace(/^https?:\/\//, "")}</span>
        <button type="button" onClick={() => copyText(url, "Link copied.")} className={buttonClass("secondary", "sm")}><Icon name="copy" size={13} />Copy</button>
        <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open: ${title}`} className={cx(buttonClass("secondary", "sm"), "px-2")}><Icon name="external" size={14} /></a>
      </div>
    </div>
  );
}

export function ShareLinks({ business, link, page, reachable, designer }: { business: string; link: string; page: string; /** false on localhost: customers cannot open the request page */ reachable: boolean; /** the full QR code designer, when the user has that tool */ designer: boolean }) {
  const [target, setTarget] = useState<"google" | "page">("google");
  const url = target === "google" ? link : page;
  const svg = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(url, DEFAULT_QR_DESIGN, null))}`, [url]);
  async function download() {
    try {
      const a = document.createElement("a");
      a.href = await renderQrPng(url, DEFAULT_QR_DESIGN, null);
      a.download = `${business.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "review"}-qr.png`;
      a.click();
    } catch { toast.error("The picture could not be made in this browser."); }
  }
  return (
    <Card title="Links to share">
      <div className="space-y-5">
        <LinkRow title="Google review link" hint="Opens Google's review box for this business." url={link} />
        <LinkRow title="Request page" hint="The customer picks a face. Everyone gets the same Google button; a low pick can also leave you a private note." url={page} />
        {!reachable && <Notice tone="amber">The request page and its QR code point to this computer, so customers cannot open them. Take both from your live PitchGix site. The Google link works everywhere.</Notice>}
        <div className="flex items-center gap-4 border-t border-line pt-5">
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser */}
          <img src={svg} alt={`QR code for the ${target === "google" ? "Google review link" : "request page"}`} width={116} height={116} className="size-29 shrink-0 rounded-xl border border-line bg-white" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">QR code</p>
            <div role="group" aria-label="What the QR code opens" className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-[var(--pgx-track)] p-1 text-xs font-medium">
              {(["google", "page"] as const).map((k) => <button key={k} type="button" aria-pressed={target === k} onClick={() => setTarget(k)} className={cx("rounded-md px-2 py-1.5 focus-visible:outline-2 focus-visible:outline-brand-500", target === k ? "bg-surface text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>{k === "google" ? "Google" : "Page"}</button>)}
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={download} className="mt-2 w-full"><Icon name="download" size={13} />Download PNG</Button>
            {designer && <Link href="/gmb/review-link" className="mt-2 block text-center text-xs font-medium text-brand-700 hover:underline">Colours, logo and PDF</Link>}
          </div>
        </div>
      </div>
    </Card>
  );
}
