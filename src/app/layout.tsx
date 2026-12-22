import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ConfirmProvider } from "@/components/confirm";
import { Toaster } from "@/components/toast";
import { SITE_URL } from "@/lib/public-meta";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  // absolute canonical, Open Graph and sitemap addresses on the public pages (src/lib/public-meta.ts)
  metadataBase: new URL(SITE_URL),
  title: { default: "PitchGix", template: "%s · PitchGix" },
  description: "Guest post and PR outreach: pitch, negotiate, publish",
  robots: { index: false, follow: false },
  // Google Search Console ownership of https://pitchgix.vercel.app/ (URL prefix property, HTML tag method)
  verification: { google: "tJxNgG8sWAbVUm5k1_8k-ANWC50AGPb5XrNU4KfQpGY" },
};

// Runs before the first paint, so the saved theme and menu width never flash.
// Theme: the saved choice, else the device setting. Menu: full width unless collapsed before.
const PREFS = `try{var d=document.documentElement,t=localStorage.getItem("pgx-theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))d.classList.add("dark");if(localStorage.getItem("pgx-side")==="rail")d.dataset.side="rail"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  // suppressHydrationWarning on <body>: browser extensions (Grammarly, password managers) add attributes to it.
  // It covers the body's own attributes only, not the page inside it.
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head><script dangerouslySetInnerHTML={{ __html: PREFS }} /></head>
      <body suppressHydrationWarning className="min-h-full font-sans"><ConfirmProvider>{children}</ConfirmProvider><Toaster /></body>
    </html>
  );
}
