// PitchGix mark: the white "P" with a paper plane, on a Vefogix-blue tile.
import Image from "next/image";
import mark from "../../public/brand/logo-p.png";
import { cx } from "./ui";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cx("grid shrink-0 place-items-center overflow-hidden rounded-[28%] bg-[#006CD9]", className)}>
      <Image src={mark} alt="" sizes="48px" className="h-auto w-[70%] select-none" draggable={false} />
    </span>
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
