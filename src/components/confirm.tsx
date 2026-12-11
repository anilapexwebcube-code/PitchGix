"use client";
// App-wide confirmation popup (replaces window.confirm). One <dialog> lives in the root layout;
// any client component asks with `const ask = useConfirm(); if (await ask({...})) ...`.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { buttonClass, cx } from "./ui";

export type ConfirmOptions = {
  title?: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" = red button, warning icon, focus starts on Cancel. */
  tone?: "danger" | "primary";
};

/**
 * What a form passes as `confirm`: plain text, or options. In text, `{count}` becomes the number of
 * ticked `ids` checkboxes and `{op}` the chosen option of the form's `op` select.
 * `dangerOps` makes the popup red when the chosen `op` is one of them.
 */
export type ConfirmSpec = string | (Omit<ConfirmOptions, "message"> & { message: string; dangerOps?: string[] });

type Ask = (o: ConfirmOptions) => Promise<boolean>;
const Ctx = createContext<Ask | null>(null);

export function useConfirm(): Ask {
  const ask = useContext(Ctx);
  // outside the provider (should not happen) fall back to the browser's own prompt
  return ask ?? (async (o) => window.confirm(typeof o.message === "string" ? o.message : o.title || "Are you sure?"));
}

/** Turns a form's `confirm` spec into popup options, filling {count} and {op} from the form. */
export function resolveConfirm(spec: ConfirmSpec, form: HTMLFormElement | null): ConfirmOptions {
  const o = typeof spec === "string" ? { message: spec } : spec;
  const op = form?.querySelector<HTMLSelectElement>("select[name=op]");
  const count = form ? form.querySelectorAll<HTMLInputElement>("input[name=ids]:checked").length : 0;
  const opText = op?.selectedOptions[0]?.textContent?.replace(/…$/, "").trim() ?? "";
  const fill = (s?: string) => s?.replace(/\{count\}/g, String(count)).replace(/\{op\}/g, opText);
  const dangerous = "dangerOps" in o && o.dangerOps ? !!op && o.dangerOps.includes(op.value) : undefined;
  return {
    title: fill(o.title), message: fill(o.message) ?? "", cancelLabel: o.cancelLabel,
    confirmLabel: fill(o.confirmLabel), tone: dangerous === undefined ? o.tone : dangerous ? "danger" : "primary",
  };
}

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  const ask = useCallback<Ask>((o) => new Promise<boolean>((resolve) => {
    setPending((prev) => { prev?.resolve(false); return { ...o, resolve }; });
  }), []);

  useEffect(() => {
    const d = ref.current;
    if (!d || !pending) return;
    if (!d.open) d.showModal();
    (pending.tone === "danger" ? cancelRef : okRef).current?.focus();
  }, [pending]);

  const close = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
    ref.current?.close();
  };

  const danger = pending?.tone === "danger";
  const dialog = (
    <dialog ref={ref} aria-labelledby="pgx-confirm-title" aria-describedby="pgx-confirm-msg"
      onCancel={(e) => { e.preventDefault(); close(false); }}
      onClick={(e) => { if (e.target === ref.current) close(false); }}
      className="pgx-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl">
      {pending && (
        <div className="p-6">
          <div className="flex gap-4">
            <span className={cx("grid size-10 shrink-0 place-items-center rounded-full text-lg", danger ? "bg-red-100 text-red-600" : "bg-brand-50 text-brand-600")} aria-hidden>
              {danger ? "!" : "?"}
            </span>
            <div className="min-w-0 pt-1">
              <h2 id="pgx-confirm-title" className="text-base font-semibold">{pending.title || (danger ? "Are you sure?" : "Please confirm")}</h2>
              <div id="pgx-confirm-msg" className="mt-1.5 text-sm leading-relaxed text-slate-600">{pending.message}</div>
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <button ref={cancelRef} type="button" className={buttonClass("secondary")} onClick={() => close(false)}>{pending.cancelLabel || "Cancel"}</button>
            <button ref={okRef} type="button" onClick={() => close(true)}
              className={cx(buttonClass("primary"), danger && "bg-red-600 hover:bg-red-700 focus-visible:outline-red-500")}>
              {pending.confirmLabel || (danger ? "Yes, continue" : "Confirm")}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );

  return (
    <Ctx.Provider value={ask}>
      {children}
      {/* rendered after the app, outside every form: its buttons must never submit the form that asked */}
      {dialog}
    </Ctx.Provider>
  );
}
