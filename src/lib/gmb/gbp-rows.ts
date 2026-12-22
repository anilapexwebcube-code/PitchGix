// One Business Profile location as the Business profiles list shows it. No server code: the tests import it.
import type { GbpLocation } from "./gbp-api";

export type ProfileRow = {
  /** locations/123 */
  name: string;
  /** accounts/456 */
  account: string;
  accountName: string;
  title: string;
  address: string;
  city: string;
  /** no shop front shown: the business goes to its customers */
  serviceAreaOnly: boolean;
  phone: string;
  website: string;
  mapsUrl: string;
  placeId: string;
  category: string;
  /** OPEN, CLOSED_TEMPORARILY, CLOSED_PERMANENTLY, or "" when Google did not say */
  status: string;
  /** Google's "voice of merchant": the owner can manage it (verified, in good standing). null: Google did not say. */
  verified: boolean | null;
  added: boolean;
  removed: boolean;
  businessId: string | null;
};

/** Only web addresses go into a link: never javascript: or data: from a profile's website field. */
export function safeHttpUrl(u: string | undefined): string {
  if (!u) return "";
  try {
    const x = new URL(u.trim());
    return x.protocol === "https:" || x.protocol === "http:" ? x.toString() : "";
  } catch { return ""; }
}

/** Google Maps links only, so a profile can't point "Maps" somewhere else. */
export function safeMapsUrl(u: string | undefined): string {
  const x = safeHttpUrl(u);
  return /^https:\/\/(maps\.google\.com\/|www\.google\.com\/maps|maps\.app\.goo\.gl\/)/.test(x) ? x : "";
}

export function rowOf(l: GbpLocation, account: string, accountName: string): Omit<ProfileRow, "added" | "removed" | "businessId"> {
  const a = l.storefrontAddress;
  const address = a ? [...(a.addressLines ?? []), a.locality, [a.administrativeArea, a.postalCode].filter(Boolean).join(" ")].map((x) => (x ?? "").trim()).filter(Boolean).join(", ") : "";
  return {
    name: l.name,
    account,
    accountName,
    title: (l.title ?? "").trim(),
    address,
    city: (a?.locality ?? "").trim(),
    serviceAreaOnly: !address && !!l.serviceArea,
    phone: (l.phoneNumbers?.primaryPhone ?? "").trim(),
    website: safeHttpUrl(l.websiteUri),
    mapsUrl: safeMapsUrl(l.metadata?.mapsUri),
    placeId: /^[\w-]{10,300}$/.test(l.metadata?.placeId ?? "") ? l.metadata!.placeId! : "",
    category: (l.categories?.primaryCategory?.displayName ?? "").trim(),
    status: l.openInfo?.status ?? "",
    verified: typeof l.metadata?.hasVoiceOfMerchant === "boolean" ? l.metadata.hasVoiceOfMerchant : null,
  };
}
