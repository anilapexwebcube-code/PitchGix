// PitchGix mark: a paper plane on a Vefogix-blue tile.
import { cx } from "./ui";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cx("shrink-0", className)}>
      <rect width="32" height="32" rx="9" fill="#006CD9" />
      <path d="M8 15.4 23.6 8.6c.7-.3 1.4.4 1.1 1.1L17.9 25.3c-.3.8-1.4.7-1.6-.1l-1.6-5.6-5.6-1.6c-.8-.2-.9-1.3-.1-1.6Z" fill="#fff" />
      <path d="m14.7 19.6 3.6-3.6" stroke="#006CD9" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** "Pitch" + "Gix" wordmark, styled like the Vefogix logo. */
export function Wordmark({ name, dark }: { name: string; dark?: boolean }) {
  const isDefault = name === "PitchGix";
  return (
    <span className={cx("truncate font-semibold tracking-tight", dark ? "text-white" : "text-slate-900")}>
      {isDefault ? <>Pitch<span className={dark ? "text-brand-300" : "text-brand-600"}>Gix</span></> : name}
    </span>
  );
}
