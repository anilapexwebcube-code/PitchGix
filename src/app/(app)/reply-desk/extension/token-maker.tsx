"use client";
import { useState, useTransition } from "react";
import { Button, Input } from "@/components/ui";
import { toast } from "@/components/toast";
import { newToken } from "./actions";

export function TokenMaker() {
  const [name, setName] = useState("Chrome on my laptop");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const r = await newToken(name);
          if (r.ok) setToken(r.token); else setError(r.error);
        });
      }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Token name" className="w-64" placeholder="Where you will use it" />
        <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create token"}</Button>
      </form>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {token && (
        <div role="status" className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-sm font-medium text-emerald-900">Copy this token now and paste it in the extension. It is shown only once.</p>
          <div className="flex flex-wrap gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-white px-2 py-1.5 font-mono text-xs text-slate-800 ring-1 ring-emerald-200">{token}</code>
            <Button type="button" size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(token).then(() => toast.success("Token copied."), () => toast.error("Could not copy. Select it and copy it yourself."))}>Copy</Button>
          </div>
          <p className="text-xs text-emerald-800">Anyone with this token can ask PitchGix questions as you. Do not share it; revoke it below if it leaks.</p>
        </div>
      )}
    </div>
  );
}
