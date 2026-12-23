"use client";

// PitchGix's brand wrappers around the React Bits components in ./reactbits.
// They follow the app's light and dark theme, use the brand blue, and stay still
// for people who ask their system for reduced motion (each component checks it).

import Link from "next/link";
import { useSyncExternalStore, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import StarBorder from "./reactbits/StarBorder";
import ShinyText from "./reactbits/ShinyText";
import GradientText from "./reactbits/GradientText";
import CountUpRaw from "./reactbits/CountUp";
import CounterRaw from "./reactbits/Counter";
import Aurora from "./reactbits/Aurora";
import NotFound from "./reactbits/NotFound";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-look", "data-look-version"] });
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

/** The theme's current values of these CSS variables, for effects that need a real colour (canvas, gradients). */
function useThemeColours(fallback: Record<`--${string}`, string>): string[] {
  const names = Object.keys(fallback).join(" ");
  const read = useSyncExternalStore(
    subscribe,
    () => { const s = getComputedStyle(document.documentElement); return names.split(" ").map((n) => s.getPropertyValue(n).trim()).join("|"); },
    () => Object.values(fallback).join("|"),
  );
  return read.split("|");
}

/**
 * A plain card: border, surface and shadow. It used to carry a blue light that followed the pointer;
 * that was taken out on request, so every card in the app looks calm and the same.
 */
export function GlowCard({ children, className = "", style, near, ...rest }: {
  children: ReactNode; className?: string; style?: CSSProperties;
  /** kept so older callers still compile; it does nothing now */
  near?: boolean;
} & Omit<ComponentProps<"div">, "children" | "className" | "style">) {
  void near;
  return (
    // overflow-x-clip keeps a glowing button's light inside the card, so the page never scrolls sideways.
    <div className={`relative isolate overflow-x-clip rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] ${className}`} style={style} {...rest}>
      {children}
    </div>
  );
}

// its corners follow the other buttons, a little rounder because it is taller
const GLOW = { "--pgx-glow-1": "#bfdbfe", "--pgx-glow-2": "#60a5fa", "--pgx-r-ctl": "10px" } as const;
const glowRadius = (r: string) => Math.round((parseFloat(r) || 0) * 1.2);

/** The main action of a tool: the brand button with a light that runs along its edge. */
export function GlowButton({ children, className = "", ...rest }: Omit<ComponentProps<"button">, "color"> & { children: ReactNode }) {
  const [light, trail, r] = useThemeColours(GLOW);
  return (
    <StarBorder
      as="button"
      theme="dark"
      color={light}
      trailColor={trail}
      backgroundColor="var(--pgx-btn)"
      textColor="var(--pgx-btn-fg)"
      borderColor="rgb(255 255 255 / 0.18)"
      radius={glowRadius(r)}
      thickness={1.5}
      duration={5}
      glow={0.7}
      hover="lap"
      className={`font-semibold shadow-[0_10px_24px_-12px_var(--pgx-btn-glow)] transition-[filter] hover:brightness-110 disabled:shadow-none ${className}`}
      {...rest}
    >
      {children}
    </StarBorder>
  );
}

/** GlowButton as a link, for a page's main call to action. `external`: a plain link (a sign-in route, not a page). */
export function GlowLink({ children, className = "", href, external = false }: { children: ReactNode; className?: string; href: string; external?: boolean }) {
  const [light, trail, r] = useThemeColours(GLOW);
  return (
    <StarBorder
      as={external ? "a" : Link}
      href={href}
      theme="dark"
      color={light}
      trailColor={trail}
      backgroundColor="var(--pgx-btn)"
      textColor="var(--pgx-btn-fg)"
      borderColor="rgb(255 255 255 / 0.18)"
      radius={glowRadius(r)}
      thickness={1.5}
      duration={5}
      glow={0.7}
      hover="lap"
      className={`font-semibold shadow-[0_10px_24px_-12px_var(--pgx-btn-glow)] transition-[filter] hover:brightness-110 ${className}`}
    >
      {children}
    </StarBorder>
  );
}

/** Status text with a light sweeping across it, for "reading…" and "writing…" moments. */
export function ShimmerText({ children, className = "" }: { children: ReactNode; className?: string }) {
  const [ink, shine] = useThemeColours({ "--color-brand-700": "#0057b0", "--pgx-shine": "#8cc4ff" });
  return (
    <ShinyText color={ink} shineColor={shine} speed={2.4} delay={0.4} className={className}>
      {children}
    </ShinyText>
  );
}

/** Brand gradient for a word or two in a heading. */
export function BrandGradient({ children }: { children: ReactNode }) {
  const colours = useThemeColours({ "--pgx-grad-1": "#006cd9", "--pgx-grad-2": "#6d28d9", "--pgx-grad-3": "#0284c7" });
  return (
    <GradientText colors={colours} animationSpeed={10} className="align-baseline">
      {children}
    </GradientText>
  );
}

/** A calm brand-blue aurora along the top of a page, behind its content (sign-in and other entry pages). */
export function AuroraBackdrop({ className = "", fill = false }: { className?: string; /** cover the whole parent instead of the top of the page */ fill?: boolean }) {
  const dark = useDarkMode();
  const sky = useThemeColours({ "--pgx-sky-1": "#2f7bff", "--pgx-sky-2": "#818cf8", "--pgx-sky-3": "#38bdf8" });
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 -z-10 ${fill ? "h-full" : "h-[70vh]"} ${className}`}>
      <Aurora
        colorStops={sky}
        amplitude={0.9}
        blend={0.6}
        speed={0.6}
        opacity={dark ? 0.9 : 0.8}
        height={dark ? 0.45 : 0.6}
      />
    </div>
  );
}

function subscribeMotion(onChange: () => void) {
  const q = window.matchMedia("(prefers-reduced-motion: reduce)");
  q.addEventListener("change", onChange);
  return () => q.removeEventListener("change", onChange);
}

/**
 * React Bits CountUp, but a plain final number for reduced motion. The PDF maker asks for reduced motion,
 * so a printed report never catches a number mid-count (or at 0 below the first screen, where it never starts).
 */
export function CountUp(props: ComponentProps<typeof CountUpRaw>) {
  const still = useSyncExternalStore(subscribeMotion, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => false);
  if (!still) return <CountUpRaw {...props} />;
  const { to, decimals, separator = "", prefix = "", suffix = "", className, style } = props;
  const [int, frac] = (decimals === undefined ? String(to) : to.toFixed(decimals)).split(".");
  const body = (separator ? int.replace(/\B(?=(\d{3})+(?!\d))/g, separator) : int) + (frac ? `.${frac}` : "");
  return <span className={className} style={style}>{prefix}{body}{suffix}</span>;
}

const noStore = () => () => {};
const bodyFont = () => getComputedStyle(document.body).fontFamily;

/**
 * The 404 scene: the number drawn with thousands of particles that gather on load and flow away from the
 * pointer (React Bits "Animated 404 Page"), standing straight (no tilt). Brand blue, follows light and dark mode, draws the number with
 * the app's own Geist font. Without WebGL, or with reduced motion, it shows a still number.
 */
export function ParticleNotFound({ title, message, homeHref, homeLabel, secondary, className = "" }: {
  title: string; message: string; homeHref: string; homeLabel: string; secondary?: ReactNode; className?: string;
}) {
  const dark = useDarkMode();
  // next/font gives Geist a generated family name: read it from the page, so the canvas draws with it too
  const font = useSyncExternalStore(noStore, bodyFont, () => null);
  return (
    <NotFound
      title={title} message={message} homeHref={homeHref} homeLabel={homeLabel} secondary={secondary}
      accent={dark ? "#5a9dff" : "#006cd9"} theme={dark ? "dark" : "light"}
      fontFamily={font ?? undefined} fontWeight={600} tilt={0}
      className={className}
    />
  );
}

/** A number whose digits roll when it changes, for a countdown. Give what holds it a label: it is not read out. */
export function RollingNumber({ value, digits = 1, className }: { value: number; digits?: number; className?: string }) {
  return <CounterRaw value={value} minDigits={digits} direction="down" duration={0.5} bounce={0} motionBlur={false} intro={false} fontSize="1em" className={className} />;
}
