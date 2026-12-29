"use client";
// A password box with an eye button that shows or hides what was typed.
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Icon } from "./icons";
import { Input, cx } from "./ui";

/** `className` is for the whole box (its width), so the eye stays inside the field. */
export function PasswordInput({ className, ...p }: Omit<ComponentProps<typeof Input>, "type" | "ref">) {
  const [shown, setShown] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  // Emptied after a save: hidden again for the next password. A failed save keeps the text (ActionForm cancels the
  // reset), so it also stays as it was; the timeout lets the form cancel first.
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onReset = (e: Event) => setTimeout(() => { if (!e.defaultPrevented) setShown(false); });
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);
  const label = shown ? "Hide password" : "Show password";
  return (
    <span className={cx("relative block", className)}>
      {/* ms-reveal: Edge draws its own eye in password boxes, which would make two */}
      <Input {...p} ref={ref} type={shown ? "text" : "password"} spellCheck={false} autoCapitalize="none"
        className="pr-10 [&::-ms-reveal]:hidden" />
      <button type="button" onClick={() => setShown(!shown)} aria-label={label} title={label}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-[var(--pgx-r-ctl)] text-slate-500 hover:text-slate-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500">
        <Icon name={shown ? "eyeOff" : "eye"} size={16} />
      </button>
    </span>
  );
}
