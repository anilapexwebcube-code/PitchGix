// The public website's header and footer: the home page (/home) and every public page
// (free tools, privacy, terms) use these, so the whole site looks like one website.
import Image from "next/image";
import Link from "next/link";
import mark from "../../../public/brand/logo-p.png";
import { ADDRESS } from "@/app/(public)/company";
import { EnterLink } from "./enter-link";
import { dm, sora } from "./fonts";
import { ThemeButton } from "./theme-button";
import "./site-chrome.css";

// On the home page the sections are on the same page. Elsewhere they are a full page load away,
// because /home has its own security headers (see FullLoad), so these are plain links, not <Link>.
const SECTIONS = [["features", "Features"], ["how", "How it works"], ["gmb", "GMB tools"], ["security", "Security"], ["faq", "FAQ"]] as const;

function Brand({ onHome }: { onHome: boolean }) {
  return (
    <a className="brand" href={onHome ? "#main" : "/home"} aria-label="PitchGix home">
      <span className="logo-tile"><Image src={mark} alt="" sizes="34px" /></span>
      <span>Pitch<span className="gix">Gix</span></span>
    </a>
  );
}

export function SiteHeader({ onHome = false }: { onHome?: boolean }) {
  return (
    <header className={`pgx-site top ${sora.variable} ${dm.variable}`}>
      <div className="wrap">
        <Brand onHome={onHome} />
        <nav className="links" aria-label="Main">
          {SECTIONS.map(([id, label]) => <a key={id} href={onHome ? `#${id}` : `/home#${id}`}>{label}</a>)}
          <Link href="/free-tools">Free tools</Link>
        </nav>
        <div className="head-actions">
          <ThemeButton />
          <EnterLink className="btn btn-grad btn-sm" />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ onHome = false }: { onHome?: boolean }) {
  return (
    <footer className={`pgx-site foot ${sora.variable} ${dm.variable}`}>
      <div className="wrap">
        <div className="foot-row">
          <Brand onHome={onHome} />
          <nav className="foot-links" aria-label="Site">
            <Link href="/free-tools">Free tools</Link>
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
