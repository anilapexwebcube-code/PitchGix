"use client";
import { useActionState } from "react";
import { Button, Input } from "@/components/ui";
import { unlockAction } from "./actions";

export function UnlockForm({ token }: { token: string }) {
  const [error, open, busy] = useActionState(unlockAction, "");
  return (
    <form action={open} className="mt-5 space-y-3">
      <input type="hidden" name="token" value={token} />
      <label className="block text-sm font-medium text-slate-700">Password
        <Input name="password" required autoFocus maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={!!error} aria-describedby="link-error" className="mt-1 h-11 w-full font-mono" /></label>
      <p id="link-error" role="alert" className="text-sm text-red-700 empty:hidden">{error}</p>
      <Button className="h-11 w-full" disabled={busy}>{busy ? "Opening…" : "Open the report"}</Button>
    </form>
  );
}
