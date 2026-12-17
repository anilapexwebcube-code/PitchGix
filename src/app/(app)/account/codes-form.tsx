"use client";
// Forms that return recovery codes: the codes are shown once, here, and never stored in readable form.
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { SubmitButton } from "@/components/forms";
import { Button, Notice } from "@/components/ui";
import type { CodesResult } from "./actions";
import { toast } from "@/components/toast";

export function CodesForm({ action, children, submitLabel }: {
  action: (p: CodesResult, f: FormData) => Promise<CodesResult>; children: ReactNode; submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const [copied, setCopied] = useState(false);
  const router = useRouter();
  useEffect(() => { if (state?.error) toast.error(state.error); }, [state]);

  if (state?.ok && state.codes) {
    const text = state.codes.join("\n");
    return (
      <div className="space-y-3">
        <Notice tone="green">Done. Save these recovery codes now: each one signs you in once if you lose your phone. They are not shown again.</Notice>
        <ol className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-sm text-slate-800 sm:max-w-md">
          {state.codes.map((c) => <li key={c}>{c}</li>)}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => { void navigator.clipboard.writeText(text).then(() => { setCopied(true); toast.success("Recovery codes copied."); }, () => toast.error("Could not copy. Select the codes and copy them by hand.")); }}>{copied ? "Copied" : "Copy codes"}</Button>
          <Button type="button" variant="secondary" onClick={() => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([`PitchGix recovery codes\n\n${text}\n`], { type: "text/plain" }));
            a.download = "pitchgix-recovery-codes.txt"; a.click(); URL.revokeObjectURL(a.href);
          }}>Download .txt</Button>
          <Button type="button" onClick={() => router.refresh()}>I saved them</Button>
        </div>
      </div>
    );
  }
  return (
    // React empties a form after every action: keep what was typed (on success the codes replace the form)
    <form action={formAction} onReset={(e) => e.preventDefault()} className="space-y-3">
      {children}
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
  );
}
