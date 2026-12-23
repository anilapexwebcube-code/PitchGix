"use client";
// "Read reviews": from the connected Google profile on the server, or by the PitchGix extension in this browser.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonClass, cx } from "@/components/ui";
import { ShimmerText } from "@/components/premium";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { pingExtension, readListingWithExtension } from "@/lib/gmb/extension-bridge";
import { EXTENSION_READS, type ReviewBusiness } from "@/lib/gmb/reviews/types";
import { refreshAction, saveReadAction } from "@/app/(app)/gmb/reviews/actions";

type B = Pick<ReviewBusiness, "id" | "name" | "connected" | "readUrl">;

/** Reads one business. Returns what changed, or throws with a plain message. */
async function readOne(b: B, say: (text: string) => void): Promise<string> {
  if (b.connected) {
    say(`Reading ${b.name} from Google…`);
    const r = await refreshAction(b.id);
    if (!r.ok) throw new Error(r.error);
    return r.message;
  }
  if (!b.readUrl) throw new Error("This business has no Google Maps link. Add it in the profile audit first.");
  say(`Reading ${b.name} on Google Maps…`);
  const found = await readListingWithExtension(b.readUrl, EXTENSION_READS, (text) => say(`${b.name}: ${text}`), { hidden: true });
  if (!found.ok) throw new Error(found.error);
  const r = await saveReadAction(b.id, found);
  if (!r.ok) throw new Error(r.error);
  return r.message;
}

export function ReadReviews({ businesses, label, variant = "secondary", size = "md", className }: { businesses: B[]; label: string; variant?: "primary" | "secondary"; size?: "sm" | "md"; className?: string }) {
  const [now, setNow] = useState("");
  const [missing, setMissing] = useState(false);
  const router = useRouter();

  async function go() {
    setMissing(false);
    setNow("Starting…");
    let list = businesses;
    if (list.some((b) => !b.connected) && !(await pingExtension())) {
      setMissing(true);
      list = list.filter((b) => b.connected);
    }
    const errors: string[] = [];
    let last = "", n = 0;
    for (const b of list) {
      try { last = await readOne(b, (text) => setNow(list.length > 1 ? `${n + 1} of ${list.length} · ${text}` : text)); n++; } catch (e) { errors.push(list.length > 1 ? `${b.name}: ${(e as Error).message}` : (e as Error).message); }
    }
    setNow("");
    if (n) toast.success(list.length > 1 ? `Read ${n} ${n === 1 ? "business" : "businesses"}.` : last);
    if (errors.length) toast.error(errors.slice(0, 3).join(" "));
    router.refresh();
  }

  return (
    <div className={cx("min-w-0", className)}>
      <button type="button" onClick={go} disabled={!!now || !businesses.length} className={buttonClass(variant, size)}>
        <Icon name="refresh" size={size === "sm" ? 13 : 15} className={now ? "animate-spin motion-reduce:animate-none" : undefined} />{label}
      </button>
      <span role="status" className="block">
        {now && <span className="mt-1.5 block max-w-72 text-xs"><ShimmerText>{now}</ShimmerText></span>}
        {missing && (
          <span className="mt-2 block max-w-80 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
            The PitchGix extension reads the reviews in your Chrome, and this browser does not have it yet. <Link href="/extension" className="font-semibold underline">Get the extension</Link>, reload this page, then press the button again.
          </span>
        )}
      </span>
    </div>
  );
}
