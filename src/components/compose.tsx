"use client";
// The Compose button of the side menu and the place its window opens. The window itself (with the editor) is only
// downloaded when someone opens it. It lives in the app frame, so it stays open while the user goes to other pages.
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Icon, SIDE_ICON } from "./icons";
import { buttonClass, cx } from "./ui";

const EVENT = "pgx-compose";
const Window = dynamic(() => import("./compose-window").then((m) => m.ComposeWindow), { ssr: false });

/** `rail`: the small one on the collapsed menu. */
export function ComposeButton({ rail }: { rail?: boolean }) {
  return (
    <button type="button" data-closes-menu aria-haspopup="dialog" aria-label="Compose a new email" data-tip={rail ? "Compose" : undefined}
      onClick={(e) => window.dispatchEvent(new CustomEvent(EVENT, { detail: e.currentTarget }))}
      className={cx(buttonClass("primary"), rail ? "h-10 w-full shrink-0" : "h-9 w-full")}>
      <Icon name="compose" size={rail ? SIDE_ICON : 16} />
      {/* empty label: SideTip shows the name when the menu is an icon rail */}
      {rail ? <span className="pgx-side-label" /> : "Compose"}
    </button>
  );
}

export function ComposeHost({ userId }: { userId: string }) {
  const [open, setOpen] = useState(0);
  const from = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const on = (e: Event) => { from.current = (e as CustomEvent<HTMLElement>).detail; setOpen((n) => n + 1); };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  // `call` goes up when Compose is pressed while the window is open: it comes back up if it was minimised
  return open > 0 && <Window userId={userId} call={open} onClose={() => { setOpen(0); from.current?.focus({ preventScroll: true }); }} />;
}
