"use client";
import { useSearchParams } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, Input } from "@/components/ui";
import { login, setupAdmin } from "./actions";

export function LoginForm() {
  const next = useSearchParams().get("next") || "/";
  return (
    <ActionForm action={login} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email"><Input name="email" type="email" autoComplete="username" required autoFocus /></Field>
      <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
      <SubmitButton className="w-full" pendingText="Signing in…">Sign in</SubmitButton>
    </ActionForm>
  );
}

export function SetupForm() {
  return (
    <ActionForm action={setupAdmin} className="space-y-4">
      <Field label="Your name"><Input name="name" required autoFocus /></Field>
      <Field label="Email"><Input name="email" type="email" autoComplete="username" required /></Field>
      <Field label="Password" hint="At least 10 characters."><Input name="password" type="password" autoComplete="new-password" required minLength={10} /></Field>
      <Field label="Confirm password"><Input name="confirm" type="password" autoComplete="new-password" required minLength={10} /></Field>
      <SubmitButton className="w-full" pendingText="Creating…">Create admin account</SubmitButton>
    </ActionForm>
  );
}
