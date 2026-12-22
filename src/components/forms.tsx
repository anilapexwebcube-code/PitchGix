"use client";
// Form helpers for Server Actions: pending state, result messages, confirmations.
import { useActionState, useCallback, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { unstable_isUnrecognizedActionError as isOldVersion } from "next/navigation";
import { buttonClass, cx } from "./ui";
import { resolveConfirm, useConfirm, type ConfirmSpec } from "./confirm";
import { toast } from "./toast";
import { GlowButton } from "./premium";

/** onSubmit handler that asks first (custom popup) and then re-submits with the same button. */
function useConfirmSubmit(spec: ConfirmSpec | undefined) {
  const ask = useConfirm();
  const confirmed = useRef(false);
  return (e: FormEvent<HTMLFormElement>) => {
    if (!spec) return;
    if (confirmed.current) { confirmed.current = false; return; }
    e.preventDefault();
    const form = e.currentTarget;
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    void ask(resolveConfirm(spec, form)).then((ok) => {
      if (!ok) return;
      confirmed.current = true;
      form.requestSubmit(submitter && submitter.form === form ? submitter : undefined);
    });
  };
}

export type ActionResult = { ok: boolean; message?: string; error?: string } | null;
export type FormAction = (prev: ActionResult, data: FormData) => Promise<ActionResult>;

/** Shows the result as a toast the moment the action returns, even if the button's row disappears with it. */
function useToastAction(action: FormAction): FormAction {
  const ref = useRef(action);
  useEffect(() => { ref.current = action; });
  return useCallback<FormAction>(async (prev, data) => {
    let r: ActionResult;
    try {
      r = await ref.current(prev, data);
    } catch (e) {
      // this tab is older than the version now live: a clear message instead of an error page
      if (!isOldVersion(e)) throw e;
      r = { ok: false, error: "PitchGix was updated. Copy anything you typed, then reload the page and try again." };
    }
    if (r?.ok && r.message) toast.success(r.message);
    else if (r && !r.ok && r.error) toast.error(r.error);
    return r;
  }, []);
}

export function SubmitButton({ children, variant = "primary", size = "md", pendingText, className, name, value, glow }: {
  children: ReactNode; variant?: "primary" | "secondary" | "danger" | "ghost"; size?: "sm" | "md"; pendingText?: string; className?: string; name?: string; value?: string;
  /** the one main action of a screen: the brand button with a light along its edge */
  glow?: boolean;
}) {
  const { pending } = useFormStatus();
  if (glow) {
    return (
      <GlowButton type="submit" name={name} value={value} disabled={pending} className={cx("h-10 text-sm", className)}>
        {pending ? (pendingText || "Saving…") : children}
      </GlowButton>
    );
  }
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={cx(buttonClass(variant, size), className)}>
      {pending ? (pendingText || "Saving…") : children}
    </button>
  );
}

/** A form bound to a server action that shows the action's success / error message. */
export function ActionForm({ action, children, className, resetOnSuccess, confirm, onSuccess }: {
  action: FormAction; children: ReactNode; className?: string; resetOnSuccess?: boolean; confirm?: ConfirmSpec; onSuccess?: () => void;
}) {
  const onSubmit = useConfirmSubmit(confirm);
  const toasted = useToastAction(action);
  // React empties a form after every action, also a failed one: skip that, so nobody has to type it all again
  const failed = useRef(false);
  const run = useCallback<FormAction>(async (prev, data) => {
    const r = await toasted(prev, data);
    failed.current = !!r && !r.ok;
    return r;
  }, [toasted]);
  const [state, formAction] = useActionState(run, null);
  const ref = useRef<HTMLFormElement>(null);
  const cb = useRef(onSuccess);
  useEffect(() => { cb.current = onSuccess; });
  useEffect(() => {
    if (!state?.ok) return;
    if (resetOnSuccess) ref.current?.reset();
    cb.current?.();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={onSubmit}
      onReset={(e) => { if (failed.current) e.preventDefault(); }}
    >
      {children}
      <ResultMessage state={state?.ok ? null : state} />
    </form>
  );
}

export function ResultMessage({ state }: { state: ActionResult }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (state.message) return <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>;
  return null;
}

/** A small one-button form (pause, delete, …) with an optional confirm prompt. */
export function InlineAction({ action, label, variant = "secondary", confirm, fields, pendingText }: {
  action: FormAction; label: ReactNode; variant?: "primary" | "secondary" | "danger" | "ghost"; confirm?: ConfirmSpec;
  fields?: Record<string, string>; pendingText?: string;
}) {
  const [, formAction] = useActionState(useToastAction(action), null);
  const onSubmit = useConfirmSubmit(confirm);
  return (
    <form action={formAction} className="inline-flex flex-col items-start" onSubmit={onSubmit}>
      {Object.entries(fields || {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {/* a destructive action (it asks with a red confirm) is always the red button, so Delete looks the same everywhere */}
      <SubmitButton variant={typeof confirm === "object" && confirm.tone === "danger" ? "danger" : variant} size="sm" pendingText={pendingText || "…"}>{label}</SubmitButton>
    </form>
  );
}

/** A plain form for a server action (e.g. sign out) that asks first. */
/** A normal form post to `action` (a path) that asks first. */
export function ConfirmForm({ action, confirm, children, className }: {
  action: string; confirm: ConfirmSpec; children: ReactNode; className?: string;
}) {
  const onSubmit = useConfirmSubmit(confirm);
  return <form action={action} method="post" onSubmit={onSubmit} className={className}>{children}</form>;
}

/** "Select all" checkbox for the `ids` checkboxes of the surrounding form. */
export function SelectAllBox({ label = "Select page" }: { label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const box = ref.current, form = box?.form;
    if (!box || !form) return;
    // shows ticked / partly ticked ("–") / empty from the row checkboxes
    const sync = () => {
      const all = [...form.querySelectorAll<HTMLInputElement>("input[name=ids]")];
      const on = all.filter((c) => c.checked).length;
      box.checked = all.length > 0 && on === all.length;
      box.indeterminate = on > 0 && on < all.length;
    };
    form.addEventListener("change", sync);
    form.addEventListener("reset", () => setTimeout(sync));
    return () => form.removeEventListener("change", sync);
  }, []);
  return (
    <label className="flex items-center gap-2 text-xs text-slate-600">
      <input ref={ref} type="checkbox" aria-label="Select all on this page" onChange={(e) => {
        const on = e.currentTarget.checked;
        e.currentTarget.form?.querySelectorAll<HTMLInputElement>("input[name=ids]").forEach((c) => { c.checked = on; });
      }} /> {label}
    </label>
  );
}
