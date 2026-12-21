"use client";

// PitchGix's brand wrappers around the React Bits components in ./reactbits.
// They follow the app's light and dark theme, use the brand blue, and stay still
// for people who ask their system for reduced motion (each component checks it).

import Link from "next/link";
import { useSyncExternalStore, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import SpotlightCard from "./reactbits/SpotlightCard";
import StarBorder from "./reactbits/StarBorder";
import ShinyText from "./reactbits/ShinyText";
import GradientText from "./reactbits/GradientText";
import CountUp from "./reactbits/CountUp";
import Aurora from "./reactbits/Aurora";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/** True while the app is in dark mode (the `dark` class on <html>). */
export function useDarkMode() {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
}

const CARD_STYLE = {
  "--spotlight-card-surface": "var(--pgx-surface)",
  "--spotlight-card-border": "var(--pgx-card-border)",
  "--spotlight-card-shadow": "var(--pgx-card-shadow)",
} as CSSProperties;

/** A card with a soft brand-blue light that follows the pointer and the keyboard focus. */
export function GlowCard({ children, className = "", style, near = true, ...rest }: {
  children: ReactNode; className?: string; style?: CSSProperties;
  /** light up a little before the pointer arrives; turn off where many cards share a page */
  near?: boolean;
} & Omit<ComponentProps<"div">, "children" | "className" | "style">) {
  const dark = useDarkMode();
  return (
    <SpotlightCard
      theme={dark ? "dark" : "light"}
      spotlightColor={dark ? "#5a9dff" : "#006cd9"}
      intensity={dark ? 0.12 : 0.22}
      spotlightSize={320}
      borderGlow={0.9}
      proximity={near ? 60 : 0}
      // overflow-x-clip keeps a glowing button's light inside the card, so the page never scrolls sideways.
      className={`overflow-x-clip rounded-2xl ${className}`}
      style={{ ...CARD_STYLE, ...style }}
      {...rest}
    >
      {children}
    </SpotlightCard>
  );
}

/** The main action of a tool: the brand button with a light that runs along its edge. */
export function GlowButton({ children, className = "", ...rest }: Omit<ComponentProps<"button">, "color"> & { children: ReactNode }) {
  return (
    <StarBorder
      as="button"
      theme="dark"
      color="#bfdbfe"
      trailColor="#60a5fa"
      backgroundColor="var(--pgx-btn)"
      textColor="#ffffff"
      borderColor="rgb(255 255 255 / 0.18)"
      radius={12}
      thickness={1.5}
      duration={5}
      glow={0.7}
      hover="lap"
      className={`font-semibold shadow-[0_10px_24px_-12px_rgb(0_108_217/0.7)] transition-[filter] hover:brightness-110 disabled:shadow-none ${className}`}
      {...rest}
    >
      {children}
    </StarBorder>
  );
}

/** GlowButton as a link, for a page's main call to action. */
export function GlowLink({ children, className = "", href }: { children: ReactNode; className?: string; href: string }) {
  return (
    <StarBorder
      as={Link}
      href={href}
      theme="dark"
      color="#bfdbfe"
      trailColor="#60a5fa"
      backgroundColor="var(--pgx-btn)"
      textColor="#ffffff"
      borderColor="rgb(255 255 255 / 0.18)"
      radius={12}
      thickness={1.5}
      duration={5}
      glow={0.7}
      hover="lap"
      className={`font-semibold shadow-[0_10px_24px_-12px_rgb(0_108_217/0.7)] transition-[filter] hover:brightness-110 ${className}`}
    >
      {children}
    </StarBorder>
  );
}

/** Status text with a light sweeping across it, for "reading…" and "writing…" moments. */
export function ShimmerText({ children, className = "" }: { children: ReactNode; className?: string }) {
  const dark = useDarkMode();
  return (
    <ShinyText color={dark ? "#7fb2ff" : "#0057b0"} shineColor={dark ? "#ffffff" : "#8cc4ff"} speed={2.4} delay={0.4} className={className}>
      {children}
    </ShinyText>
  );
}

/** Brand gradient for a word or two in a heading. */
export function BrandGradient({ children }: { children: ReactNode }) {
  const dark = useDarkMode();
  return (
    <GradientText colors={dark ? ["#5a9dff", "#a78bfa", "#38bdf8"] : ["#006cd9", "#6d28d9", "#0284c7"]} animationSpeed={10} className="align-baseline">
      {children}
    </GradientText>
  );
}

/** A calm brand-blue aurora along the top of a page, behind its content (sign-in and other entry pages). */
export function AuroraBackdrop({ className = "", fill = false }: { className?: string; /** cover the whole parent instead of the top of the page */ fill?: boolean }) {
  const dark = useDarkMode();
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 -z-10 ${fill ? "h-full" : "h-[70vh]"} ${className}`}>
      <Aurora
        colorStops={dark ? ["#1d4ed8", "#5a9dff", "#7c3aed"] : ["#2f7bff", "#818cf8", "#38bdf8"]}
        amplitude={0.9}
        blend={0.6}
        speed={0.6}
        opacity={dark ? 0.9 : 0.8}
        height={dark ? 0.45 : 0.6}
      />
    </div>
  );
}

export { CountUp };
