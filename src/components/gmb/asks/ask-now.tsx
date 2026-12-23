"use client";
// Asking one customer right now: by email from PitchGix, or by WhatsApp or text from the user's own phone.
import { useState } from "react";
import { Button, Card, Field, Input, Notice, Textarea, buttonClass, cx } from "@/components/ui";
import { GlowButton } from "@/components/premium";
import { Icon, type IconName, Then } from "@/components/icons";
import { ProblemList, copyText, useRun } from "@/components/gmb/reviews/shared";
import { askMessage, askProblems, smsLink, waDigits, waLink } from "@/lib/gmb/asks/rules";
import { askByEmailAction, shareAction } from "@/app/(app)/gmb/get-reviews/actions";

type Way = "email" | "whatsapp" | "sms";
const WAYS: { key: Way; label: string; icon: IconName }[] = [{ key: "email", label: "Email", icon: "send" }, { key: "whatsapp", label: "WhatsApp", icon: "phone" }, { key: "sms", label: "Text message", icon: "inbox" }];

export function AskNow({ clientId, business, link, from, today, cap }: { clientId: string; business: string; link: string; /** the mailbox emails go out from; null = none picked */ from: string | null; today: number; cap: number }) {
  const [way, setWay] = useState<Way>(from ? "email" : "whatsapp");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const { busy, run } = useRun();
  const problems = askProblems(note), text = askMessage(name, business, link);
  const badNumber = !!phone.trim() && !waDigits(phone);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (await run("send", () => askByEmailAction(clientId, { name, email, note }), `Request sent to ${email.trim()}.`)) { setName(""); setEmail(""); setNote(""); }
  }
  const opened = (channel: "sms" | "whatsapp") => { void run("share", () => shareAction(clientId, channel, name, phone)); };

  return (
    <Card title="Ask a customer now" description="Everyone gets the same words and the same link, as Google asks.">
      <div role="tablist" aria-label="How to ask" className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--pgx-track)] p-1">
        {WAYS.map((w) => (
          <button key={w.key} id={`ask-tab-${w.key}`} type="button" role="tab" aria-selected={way === w.key} aria-controls="ask-panel" onClick={() => setWay(w.key)}
            className={cx("flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500", way === w.key ? "bg-surface text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
            <Icon name={w.icon} size={15} className="hidden sm:block" />{w.label}
          </button>
        ))}
      </div>
      <div id="ask-panel" role="tabpanel" aria-labelledby={`ask-tab-${way}`} className="mt-5">
        {way === "email" ? (
          <form onSubmit={send} className="space-y-4">
            {!from && <Notice tone="amber">Pick the mailbox the emails go out from under Automation <Then /> Settings first.</Notice>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Customer's name"><Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="off" placeholder="Asha Verma" /></Field>
              <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoComplete="off" placeholder="asha@example.com" /></Field>
            </div>
            <Field label="A personal line (optional)" hint="Goes into the email under “Thank you for choosing us”.">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder="It was a pleasure working on your new kitchen last week." />
            </Field>
            <ProblemList problems={problems} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">{from && <>From {from} · </>}<span className="font-medium tabular-nums text-slate-700">{today} of {cap}</span> sent today · one request a month per customer</p>
              <GlowButton type="submit" disabled={!!busy || !from || !problems.ok} className="h-10 px-1 text-sm">{busy === "send" ? "Sending…" : "Send the request"}</GlowButton>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Customer's name (optional)"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" placeholder="Asha Verma" /></Field>
              <Field label="Mobile number (optional)" hint={way === "whatsapp" ? "With country code. Empty: WhatsApp asks who to send it to." : "Empty: you pick the person in your messages app."}><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} autoComplete="off" placeholder="+91 98765 43210" /></Field>
            </div>
            <div className="rounded-xl rounded-tl-sm border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-relaxed text-slate-800 [overflow-wrap:anywhere]">{text}</div>
            {badNumber && way === "whatsapp" && <p className="text-xs text-red-700 dark:text-red-300">This number is too short or too long. Write it with the country code.</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">It goes out from your own phone. PitchGix notes who you asked.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={() => copyText(text, "Message copied.")}><Icon name="copy" size={14} />Copy message</Button>
                {way === "whatsapp"
                  ? <a href={badNumber ? undefined : waLink(phone, text)} aria-disabled={badNumber} target="_blank" rel="noopener noreferrer" onClick={() => !badNumber && opened("whatsapp")} className={cx(buttonClass(), badNumber && "pointer-events-none opacity-50")}><Icon name="external" size={14} />Open WhatsApp</a>
                  : <a href={smsLink(phone, text)} onClick={() => opened("sms")} className={buttonClass()}><Icon name="phone" size={14} />Open messages</a>}
              </div>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
