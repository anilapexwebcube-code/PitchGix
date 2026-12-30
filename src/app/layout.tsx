import type { Metadata } from "next";
import { Geist, Geist_Mono, IBM_Plex_Sans, Inter, Literata, Manrope, Nunito } from "next/font/google";
import "./globals.css";
import { ConfirmProvider } from "@/components/confirm";
import { Toaster } from "@/components/toast";
import { SITE_URL } from "@/lib/public-meta";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// the fonts a theme can use (src/lib/look/theme.ts). Served by us, and a browser fetches only the one in use.
const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"], preload: false });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], preload: false });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], preload: false });
const plex = IBM_Plex_Sans({ variable: "--font-plex", subsets: ["latin"], weight: ["400", "500", "600", "700"], preload: false });
const literata = Literata({ variable: "--font-literata", subsets: ["latin"], preload: false });
const FONTS = [geistSans, geistMono, nunito, inter, manrope, plex, literata].map((f) => f.variable).join(" ");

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
// Light or dark: the saved choice, else the device setting. Theme: the person's pick (look-sync.tsx), else the workspace's. Menu: full width unless collapsed before.
const PREFS = `try{var d=document.documentElement,t=localStorage.getItem("pgx-theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))d.classList.add("dark");if(localStorage.getItem("pgx-side")==="rail")d.dataset.side="rail";var l=localStorage.getItem("pgx-look");if(/^[0-2]$/.test(l))d.dataset.look=l}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  // suppressHydrationWarning on <body>: browser extensions (Grammarly, password managers) add attributes to it.
  // It covers the body's own attributes only, not the page inside it.
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning className={`${FONTS} h-full antialiased`}>
      <head><script dangerouslySetInnerHTML={{ __html: PREFS }} /></head>
      <body suppressHydrationWarning className="min-h-full font-sans"><ConfirmProvider>{children}</ConfirmProvider><Toaster /></body>
    </html>
  );
}
