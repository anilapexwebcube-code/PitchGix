// The public website's header and footer: the home page (/home) and every public page
// (free tools, privacy, terms) use these, so the whole site looks like one website.
import Image from "next/image";
import Link from "next/link";
import mark from "../../../public/brand/logo-p.png";
import { ADDRESS } from "@/app/(public)/company";
import { EnterLink } from "./enter-link";
import { FeaturesNav, MobileMenu } from "./features-menu";
import { dm, sora } from "./fonts";
import { ThemeButton } from "./theme-button";
import "./site-chrome.css";

// Links to home page sections are full page loads (plain <a>), because /home has its own
// security headers (see FullLoad). The header's menus are in features-menu.tsx.

function Brand({ onHome }: { onHome: boolean }) {
  return (
    <a className="brand flex shrink-0 items-center gap-2 text-[1.05rem] font-bold tracking-[-.02em] sm:gap-2.5 sm:text-[1.15rem]" href={onHome ? "#main" : "/home"} aria-label="PitchGix home">
      <span className="logo-tile"><Image src={mark} alt="" sizes="34px" /></span>
      <span>Pitch<span className="gix">Gix</span></span>
    </a>
  );
}

export function SiteHeader({ onHome = false }: { onHome?: boolean }) {
  return (
    <header className={`pgx-site top sticky top-0 z-50 border-b border-b-[color:var(--line)] ${sora.variable} ${dm.variable}`}>
      <div className="wrap mx-auto flex h-[68px] w-full max-w-[1200px] items-center justify-between gap-2 px-3 sm:gap-5 sm:px-6">
        <Brand onHome={onHome} />
        <FeaturesNav onHome={onHome} />
        <div className="head-actions flex shrink-0 items-center gap-2 sm:gap-2.5">
          <ThemeButton />
          <EnterLink className="btn btn-grad btn-sm mobile-header-cta" />
          <MobileMenu onHome={onHome} accountLink={<EnterLink className="btn btn-grad btn-sm" />} />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ onHome = false }: { onHome?: boolean }) {
  return (
    <footer className={`pgx-site foot border-t border-t-[color:var(--line)] ${sora.variable} ${dm.variable}`}>
      <div className="wrap mx-auto grid w-full max-w-[1200px] gap-[18px] px-6 py-9">
        <div className="foot-row flex flex-wrap items-center justify-between gap-x-7 gap-y-4">
          <Brand onHome={onHome} />
          <nav className="foot-links flex flex-wrap gap-x-6 gap-y-3 text-[.925rem]" aria-label="Site">
            <Link href="/free-tools">Free tools</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/help">Help and guides</Link>
            <Link href="/contact">Contact Us</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Service</Link>
            <EnterLink />
          </nav>
        </div>
        <p className="small">© PitchGix. {ADDRESS}</p>
      </div>
    </footer>
  );
}
