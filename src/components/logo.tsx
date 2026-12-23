// PitchGix mark: the white "P" with a paper plane, on a Vefogix-blue tile.
import Image from "next/image";
import mark from "../../public/brand/logo-p.png";
import { cx } from "./ui";

/** `logo`: the fingerprint of the workspace's own logo (getLook), shown in place of ours. */
export function LogoMark({ className, logo }: { className?: string; logo?: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element -- our own route, already small
  if (logo) return <img src={`/api/brand/logo?v=${logo}`} alt="" width={36} height={36} draggable={false} className={cx("shrink-0 select-none object-contain", className)} />;
  return (
    <span aria-hidden="true" className={cx("grid shrink-0 place-items-center overflow-hidden rounded-[28%] bg-[#006CD9]", className)}>
      <Image src={mark} alt="" sizes="48px" className="h-auto w-[70%] select-none" draggable={false} />
    </span>
  );
}

/** "Pitch" + "Gix" wordmark, styled like the Vefogix logo. `dark`: on the side menu, whose colours it takes. */
export function Wordmark({ name, dark }: { name: string; dark?: boolean }) {
  const isDefault = name === "PitchGix";
  return (
    <span className={cx("truncate font-semibold tracking-tight", dark ? "text-[var(--pgx-side-fg)]" : "text-slate-900")}>
      {isDefault ? <>Pitch<span className={dark ? "text-[var(--pgx-side-name)]" : "text-brand-600"}>Gix</span></> : name}
    </span>
  );
}
