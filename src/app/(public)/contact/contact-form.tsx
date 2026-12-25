"use client";

import { useEffect, useRef, useState, type FocusEvent, type FormEvent, type ReactNode } from "react";
import { CONTACT_ENQUIRY_TYPES, CONTACT_FIELDS, CONTACT_LIMITS, contactFieldError, type ContactErrors, type ContactField } from "@/lib/contact-enquiry";
import { Icon } from "@/components/icons";
import { GlowButton } from "@/components/premium";
import { Button, cx, Input, Notice, Select, Textarea } from "@/components/ui";

const FAILED = "Your message couldn’t be sent right now. Please try again shortly.";
// 16px text on phones, so iOS does not zoom in when a field is tapped
const control = "h-11 max-sm:text-base aria-invalid:border-red-500 aria-invalid:focus:ring-red-100";
const isField = (name: string): name is ContactField => (CONTACT_FIELDS as readonly string[]).includes(name);

/** What a control needs so its label, hint and error are read out with it. */
const wire = (field: ContactField, error?: string, hint?: boolean) => ({
  id: `contact-${field}`,
  name: field,
  required: true,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": cx(error && `contact-${field}-error`, hint && `contact-${field}-hint`) || undefined,
});

function Row({ field, label, error, hint, children }: { field: ContactField; label: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={`contact-${field}`} className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>
      {children}
      {(error || hint) && (
        <div className="mt-1.5 flex items-start justify-between gap-3 text-xs">
          {error && <p id={`contact-${field}-error`} className="flex items-start gap-1.5 font-medium text-red-700"><Icon name="alert" size={14} className="mt-px shrink-0" />{error}</p>}
          {hint && <p id={`contact-${field}-hint`} className="ml-auto shrink-0 tabular-nums text-slate-500">{hint}</p>}
        </div>
      )}
    </div>
  );
}

export function ContactForm() {
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [problem, setProblem] = useState("");
  const [length, setLength] = useState(0);
  const [sentTo, setSentTo] = useState("");
  const done = useRef<HTMLHeadingElement>(null);

  // the shorter confirmation replaces the form: move the reader there, and keep all of it clear of the sticky header
  useEffect(() => {
    if (!sentTo) return;
    done.current?.focus({ preventScroll: true });
    done.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [sentTo]);

  const check = (field: ContactField, value: string) => setErrors((e) => ({ ...e, [field]: contactFieldError(field, value) }));

  function onBlur(event: FocusEvent<HTMLFormElement>) {
    const el = event.target as unknown as HTMLInputElement;
    // an empty field someone only tabs through is not a mistake yet
    if (isField(el.name) && el.value.trim()) check(el.name, el.value);
  }

  function onChange(event: FormEvent<HTMLFormElement>) {
    const el = event.target as HTMLInputElement;
    if (el.name === "message") setLength(el.value.length);
    if (isField(el.name) && errors[el.name]) check(el.name, el.value);
  }

  function show(form: HTMLFormElement, next: ContactErrors) {
    setErrors(next);
    const first = CONTACT_FIELDS.find((f) => next[f]);
    if (first) (form.elements.namedItem(first) as HTMLElement | null)?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setProblem("");

    const found: ContactErrors = {};
    for (const f of CONTACT_FIELDS) {
      const error = contactFieldError(f, values[f] ?? "");
      if (error) found[f] = error;
    }
    if (Object.keys(found).length) return show(form, found);

    setErrors({});
    setSending(true);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
        signal: AbortSignal.timeout(30_000),
      });
      const data = await response.json().catch(() => null) as { ok?: boolean; message?: string; errors?: ContactErrors } | null;
      if (response.ok && data?.ok) {
        setLength(0);
        setSentTo(values.email.trim());
        return;
      }
      setProblem(data?.message || FAILED);
      if (data?.errors) show(form, data.errors);
    } catch {
      setProblem("We couldn’t reach PitchGix. Check your connection and try again. Your message is still here.");
    } finally {
      setSending(false);
    }
  }

  if (sentTo) {
    return (
      <div className="flex flex-1 scroll-mt-24 flex-col items-center justify-center py-10 text-center">
        <span className="grid size-14 place-items-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700"><Icon name="check" size={26} /></span>
        <h2 ref={done} tabIndex={-1} className="mt-5 text-xl font-bold tracking-tight text-slate-900 outline-none">Your message has been sent</h2>
        <p className="mt-2 max-w-sm text-sm leading-6 text-slate-600">
          Thank you. The PitchGix team will reply to <span className="font-medium text-slate-900 [overflow-wrap:anywhere]">{sentTo}</span>.
        </p>
        <Button type="button" variant="secondary" className="mt-6" onClick={() => setSentTo("")}>Send another message</Button>
      </div>
    );
  }

  return (
    <>
      <h2 id="contact-form-title" className="text-xl font-bold tracking-tight text-slate-900">Send us a message</h2>
      <p className="mt-1 text-sm text-slate-600">All fields are required.</p>
      <form onSubmit={submit} onBlur={onBlur} onChange={onChange} noValidate aria-labelledby="contact-form-title" className="mt-6 space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Row field="name" label="Name" error={errors.name}>
            <Input {...wire("name", errors.name)} autoComplete="name" maxLength={CONTACT_LIMITS.name.max} placeholder="Your full name" className={control} />
          </Row>
          <Row field="email" label="Email" error={errors.email}>
            <Input {...wire("email", errors.email)} type="email" autoComplete="email" maxLength={CONTACT_LIMITS.email.max} placeholder="you@example.com" className={control} />
          </Row>
          <Row field="type" label="Enquiry type" error={errors.type}>
            <Select {...wire("type", errors.type)} defaultValue="" className={control}>
              <option value="" disabled>Choose a type</option>
              {CONTACT_ENQUIRY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </Select>
          </Row>
          <Row field="subject" label="Subject" error={errors.subject}>
            <Input {...wire("subject", errors.subject)} maxLength={CONTACT_LIMITS.subject.max} placeholder="What is it about?" className={control} />
          </Row>
        </div>
        <Row field="message" label="Message" error={errors.message} hint={`${length.toLocaleString("en-US")} / ${CONTACT_LIMITS.message.max.toLocaleString("en-US")}`}>
          <Textarea {...wire("message", errors.message, true)} maxLength={CONTACT_LIMITS.message.max} rows={6}
            placeholder="Tell us what you need. For a technical issue, add what you did and what happened."
            className={cx(control.replace("h-11 ", ""), "resize-y")} />
        </Row>
        {/* Hidden from people; scripts that fill in every field give themselves away */}
        <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
          <label htmlFor="contact-website">Leave this field empty</label>
          <input id="contact-website" name="website" tabIndex={-1} autoComplete="off" />
        </div>
        {problem && <div role="alert"><Notice tone="red">{problem}</Notice></div>}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <GlowButton type="submit" disabled={sending} className="h-11 w-full shrink-0 px-6 text-sm disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
            {sending ? "Sending…" : "Send message"}
          </GlowButton>
          <p className="text-xs leading-5 text-slate-500">
            We use your details to answer your enquiry. See the <a href="/privacy" className="font-medium text-brand-700 hover:underline">privacy policy</a>.
          </p>
        </div>
      </form>
    </>
  );
}
