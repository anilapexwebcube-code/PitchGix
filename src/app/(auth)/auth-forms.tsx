"use client";
import { useSearchParams } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PasswordInput } from "@/components/password-input";
import { Field, Input } from "@/components/ui";
import { cancelLoginCode, login, setupAdmin, verifyLoginCode } from "./actions";

export function LoginForm() {
  const next = useSearchParams().get("next") || "/";
  return (
    <ActionForm action={login} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email"><Input name="email" type="email" autoComplete="username" required autoFocus /></Field>
      <Field label="Password"><PasswordInput name="password" aria-label="Password" autoComplete="current-password" required /></Field>
      <SubmitButton glow className="w-full" pendingText="Signing in…">Sign in</SubmitButton>
    </ActionForm>
  );
}

export function SetupForm() {
  return (
    <ActionForm action={setupAdmin} className="space-y-4">
      <Field label="Your name"><Input name="name" required autoFocus /></Field>
      <Field label="Email"><Input name="email" type="email" autoComplete="username" required /></Field>
      <Field label="Password" hint="At least 12 characters. A phrase of a few words works well."><PasswordInput name="password" aria-label="Password" autoComplete="new-password" required minLength={12} maxLength={128} /></Field>
      <Field label="Confirm password"><PasswordInput name="confirm" aria-label="Confirm password" autoComplete="new-password" required minLength={12} maxLength={128} /></Field>
      <SubmitButton glow className="w-full" pendingText="Creating…">Create admin account</SubmitButton>
    </ActionForm>
  );
}

export function VerifyForm() {
  return (
    <div className="space-y-4">
      <ActionForm action={verifyLoginCode} className="space-y-4">
        <Field label="Code" hint="Lost your phone? Enter one of your recovery codes instead (like abcd-efgh-jkmn).">
          <Input name="code" autoComplete="one-time-code" inputMode="text" required autoFocus maxLength={20} className="font-mono tracking-widest" />
        </Field>
        <SubmitButton glow className="w-full" pendingText="Checking…">Verify</SubmitButton>
      </ActionForm>
      <form action={cancelLoginCode}><button className="w-full text-center text-xs text-slate-500 hover:text-slate-700">Use a different account</button></form>
    </div>
  );
}
