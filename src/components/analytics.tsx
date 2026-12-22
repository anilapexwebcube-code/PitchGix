import Script from "next/script";
import { AnalyticsGuard } from "./analytics-guard";

// Google Tag Manager (the GA tags live in the container). Only on the public marketing pages:
// the signed-in app, client report links (/r/…) and email links (/t/…, /u/…) carry client data
// and secret tokens in their addresses, which must not be sent to Google.
// The CSP allows Google's tag hosts (src/lib/csp.ts).
export const GTM_ID = "GTM-MLZMKQ8B";

export function Analytics() {
  return (
    <>
      <Script id="gtm-init" strategy="afterInteractive">
        {"window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());"}
      </Script>
      <Script id="gtm" strategy="afterInteractive" src={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`} />
      <AnalyticsGuard />
    </>
  );
}
