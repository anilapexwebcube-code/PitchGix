// A Google error under a Search Console or Analytics picker. The Google Cloud pages in it (see apiOffMessage
// in src/lib/site-audit/google.ts) become links, so switching an API on is one click away.
import { Icon } from "@/components/icons";

const CLOUD = /(https:\/\/console\.cloud\.google\.com\/apis\/library\/[a-z0-9.-]+\.googleapis\.com(?:\?project=\d+)?)/i;

const LABEL: Record<string, string> = {
  "searchconsole.googleapis.com": "Switch on the Search Console API",
  "analyticsadmin.googleapis.com": "Switch on the Analytics Admin API",
  "analyticsdata.googleapis.com": "Switch on the Analytics Data API",
};

export function GoogleErrorText({ text }: { text: string }) {
  const parts = text.split(CLOUD);
  const links = parts.filter((p) => CLOUD.test(p));
  return (
    <span className="block text-xs font-normal leading-5 text-red-700">
      {parts.filter((p) => !CLOUD.test(p)).join("").trim()}
      {links.length > 0 && (
        <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {links.map((url) => {
            const service = /library\/([^?]+)/.exec(url)?.[1] ?? "";
            return (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                {LABEL[service] ?? "Open in Google Cloud"}<Icon name="external" size={11} />
              </a>
            );
          })}
        </span>
      )}
    </span>
  );
}
