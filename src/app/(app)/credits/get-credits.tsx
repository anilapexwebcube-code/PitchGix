"use client";
// The packs and the custom amount with its volume prices: one click goes to Stripe's page, where the order is checked and paid.
// Without payments an admin is sent to connect Stripe, and a user can ask an admin. Also the card, the automatic top-up and promo codes.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ActionForm, SubmitButton, type FormAction } from "@/components/forms";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Button, Field, Input, Notice, Textarea, buttonClass, cx } from "@/components/ui";
import { MAX_NOTE, MAX_ORDER, UNITS, countOf, nextTier, offerOf, quote, tierOf, tierRange, withPromo, type CreditPlan, type CreditUnit, type Promo } from "@/lib/link-building/credit-plan";
import { formatMoney } from "@/lib/price";
import { Popup } from "../link-building/new/campaign-strategy";
import { addCard, buyCredits, changeCredits, confirmPayment, declineRequest, requestCredits, saveAutoTopUp, savePromos, tryPromo } from "./actions";

const num = (n: number) => n.toLocaleString("en");
/** The price of one credit, always with cents. */
const rate = (x: number, currency: string) => { const s = formatMoney(x, currency); return s.includes(".") ? s : `${s}.00`; };
const box = "rounded-xl border border-[var(--pgx-card-border)]";

/** A form in a popup with an optional note. It closes once it worked. */
function NoteForm({ title, text, action, fields, note, submit, danger, onClose, children }: {
  title: string; text?: ReactNode; action: FormAction; fields: Record<string, string>; note: { label: string; hint: string; required?: boolean }; submit: string; danger?: boolean; onClose: () => void; children?: ReactNode;
}) {
  return (
    <Popup title={title} onClose={onClose}>
      {text && <div className="mt-1.5 text-sm text-slate-600">{text}</div>}
      <ActionForm action={action} onSuccess={onClose} className="mt-4 space-y-4">
        {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        {children}
        <Field label={note.label} hint={note.hint}><Textarea name="note" rows={3} maxLength={MAX_NOTE} required={note.required} /></Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
          <SubmitButton variant={danger ? "danger" : "primary"} pendingText="Sending…">{submit}</SubmitButton>
        </div>
      </ActionForm>
    </Popup>
  );
}

/** Goes to the part of the page its address names (#transactions): that part arrives after the page itself has opened. */
export function ScrollToPart() {
  useEffect(() => { document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, []);
  return null;
}

/** After paying: asks the server whether the order is paid, says so, and takes it out of the address. `campaign`: the one it was for. */
export function PaidNotice({ id, campaign }: { id: string; campaign: string }) {
  const [state, setState] = useState<{ tone: "blue" | "green" | "amber" | "red"; text: string }>({ tone: "blue", text: "Checking your payment…" });
  const router = useRouter(), path = usePathname(), asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void confirmPayment(id).then((r) => {
      setState(r.ok ? { tone: r.paid ? "green" : "amber", text: r.text } : { tone: "red", text: r.error });
      if (r.ok && r.paid) { toast.success(r.text); router.replace(campaign ? `${path}?campaign=${campaign}` : path); }
    }, () => setState({ tone: "red", text: "Your payment could not be checked. Reload this page." }));
  }, [id, campaign, path, router]);
  return <div role="status"><Notice tone={state.tone}>{state.text}</Notice></div>;
}

/** Leaves for Stripe's page once the server made it. `busy` is what was pressed. */
function useGo() {
  const [state, setState] = useState<{ busy: string | null; error: string }>({ busy: null, error: "" });
  // the browser's Back button brings this page back as it was left
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) setState({ busy: null, error: "" }); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const go = async (start: () => Promise<{ ok: true; url: string } | { ok: false; error: string }>, what = "it") => {
    setState({ busy: what, error: "" });
    const r = await start().catch(() => ({ ok: false as const, error: "PitchGix could not be reached. Try again." }));
    if (r.ok) window.location.assign(r.url); else setState({ busy: null, error: r.error });
  };
  return { ...state, go };
}
const Problem = ({ text }: { text: string }) => <div role="alert">{text && <p className="mt-3 text-sm text-red-700">{text}</p>}</div>;

/** Buying one kind of credit: straight to Stripe's page, or what to do while payments are off. */
function useBuy(unit: CreditUnit, admin: boolean, pay: boolean, campaign: string, promo = "") {
  const { busy, error, go } = useGo(), [off, setOff] = useState<number | null>(null);
  const buy = (amount: number) => (pay ? void go(() => buyCredits({ unit, amount: String(amount), promo, campaign }), String(amount)) : setOff(amount));
  return { busy, error, buy, popup: off !== null && <PaymentsOff unit={unit} amount={off} admin={admin} onClose={() => setOff(null)} /> };
}
/** Nothing can be paid yet: an admin connects Stripe, anyone else can ask an admin for the credits. */
function PaymentsOff({ unit, amount, admin, onClose }: { unit: CreditUnit; amount: number; admin: boolean; onClose: () => void }) {
  if (!admin) return <Ask unit={unit} amount={amount} onClose={onClose} title="Payments are not on yet" text="An admin has not connected Stripe yet, so nothing can be paid now. You can ask an admin for these credits instead." />;
  return (
    <Popup title="Connect Stripe first" onClose={onClose}>
      <p className="mt-1.5 text-sm text-slate-600">Buying opens Stripe&apos;s payment page, and Stripe is not connected yet. Add your Stripe secret key under Payments with Stripe on this page.</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
        <a href="#payments" onClick={onClose} className={buttonClass("primary")}>Connect Stripe</a>
      </div>
    </Popup>
  );
}
const amountField = (unit: CreditUnit, amount: number) => { const { min, max, step } = UNITS[unit]; return <Field label={`${UNITS[unit].name.replace(/^./, (c) => c.toUpperCase())}s`}><Input name="amount" type="number" min={min} max={max} step={step} required defaultValue={amount} /></Field>; };
/** A user asks the admins for credits; nothing is paid. */
function Ask({ unit, amount, title, text, onClose }: { unit: CreditUnit; amount: number; title: string; text: string; onClose: () => void }) {
  return <NoteForm title={title} text={text} onClose={onClose} action={requestCredits} fields={{ unit }} submit="Send request" note={{ label: "Note for the admin (optional)", hint: "For example, what you need them for." }}>{amountField(unit, amount)}</NoteForm>;
}

const MOST: Record<CreditUnit, string> = { link: "Most popular", audit: "Best value", grid: "Best value" };
/** 102 scans are "about 100". */
const about = (n: number) => { const at = 10 ** Math.max(0, String(Math.floor(n)).length - 2); return num(Math.floor(n / at) * at); };

/** The packs and the custom amount of one kind of credit. `campaign`: the one that needs them, to come back to. */
export function GetCredits({ unit, plan, admin, pay, campaign }: { unit: CreditUnit; plan: CreditPlan; admin: boolean; pay: boolean; campaign: string }) {
  const { min, max, step, start } = UNITS[unit], { packs, tiers } = offerOf(plan, unit);
  const [typed, setTyped] = useState(String(start)), [promo, setPromo] = useState<{ code: string; percent: number } | null>(null), [asking, setAsking] = useState(false);
  const { busy, error, buy, popup } = useBuy(unit, admin, pay, campaign, promo?.code);
  const n = Number(typed || NaN), ok = Number.isInteger(n) && n >= min && n <= max && n % step === 0;
  const cost = ok ? quote(plan, n, unit) : null, tier = ok ? tierOf(plan, n, unit) : null, next = ok ? nextTier(plan, n, unit) : null;
  const money = (x: number) => formatMoney(x, plan.currency), verb = unit === "link" ? "Purchase" : "Buy";
  /** The price, and what a promo code makes of it. */
  const price = (total: number) => (promo ? <><s className="text-[.7em] font-medium text-slate-500">{money(total)}</s> {money(withPromo(total, promo))}</> : money(total));
  const button = (amount: number) => (busy === String(amount) ? "Opening Stripe…" : verb);
  const wrong = !ok && typed !== "" && <p role="alert" className="text-sm text-red-700">Use a whole number from {num(min)} to {num(max)}{step > 1 && `, in steps of ${num(step)}`}.</p>;
  const field = <Input type="number" min={min} max={max} step={step} required value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`${UNITS[unit].name}s`} />;
  const more = (
    <>
      <Problem text={error} />
      <div className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        {pay ? <PromoCode unit={unit} amount={packs.find((p) => quote(plan, p.credits, unit))?.credits ?? start} promo={promo} onChange={setPromo} /> : <p className="text-sm text-slate-600">Payments are not on yet.</p>}
        {!admin && <button type="button" className="text-sm font-medium text-brand-700 hover:underline" onClick={() => setAsking(true)}>Ask an admin for credits instead</button>}
      </div>
      {asking && <Ask unit={unit} amount={ok ? n : start} onClose={() => setAsking(false)} title={`Ask for ${UNITS[unit].name}s`} text="An admin gets your request. Once it is approved, the credits are added to the team's balance. No payment is taken." />}
      {popup}
    </>
  );
  const frame = (popular: boolean) => cx("rounded-xl border-2 p-5", popular ? "border-brand-600 bg-brand-50/40" : "border-[var(--pgx-card-border)]");

  if (unit !== "link") {
    const each = (x: number) => (unit === "grid" ? `${rate(x, plan.currency)} per 1,000` : `${money(x)} each`);
    const says = (credits: number, price: number | null) => `${unit === "grid" ? `About ${about(credits / 49)} scans at 7 by 7` : `${num(credits)} Business Profile audit${credits === 1 ? "" : "s"}`}${price === null ? "" : `, ${each(price)}`}.`;
    return (
      <>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
          {packs.map((p) => {
            const q = quote(plan, p.credits, unit);
            return (
              <li key={p.credits} className={cx("relative flex flex-col", frame(p.popular))}>
                {p.popular && <span className="absolute -top-3 left-4 rounded-full bg-surface"><Badge tone="blue">{MOST[unit]}</Badge></span>}
                <p className="text-base font-semibold text-slate-900">{countOf(p.credits, unit)}</p>
                {q && <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">{price(q.total)}</p>}
                <p className="mb-4 mt-1.5 text-xs text-slate-600">{says(p.credits, q?.each ?? null)}</p>
                <Button type="button" variant={p.popular ? "primary" : "secondary"} className="mt-auto w-full" disabled={!!busy} onClick={() => buy(p.credits)} aria-label={`${verb} ${countOf(p.credits, unit)}`}>{button(p.credits)}</Button>
              </li>
            );
          })}
          <li>
            <form className={cx("flex h-full flex-col border-dashed", frame(false))} onSubmit={(e) => { e.preventDefault(); if (ok) buy(n); }}>
              <p className="mb-2 text-base font-semibold text-slate-900">Any amount</p>
              {field}
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900" aria-live="polite">{cost && price(cost.total)}</p>
              <div className="mb-4 mt-1.5 text-xs text-slate-600">{wrong || `${unit === "grid" ? "In thousands, from 1,000." : `${num(min)} to ${num(max)} credits.`}${tiers.length ? ` ${tiers.map((x, i) => `${i ? (unit === "grid" ? rate(x.price, plan.currency) : money(x.price)) : each(x.price)}${i ? ` from ${num(x.from)}` : ""}`).join(", ")}.` : ""}`}</div>
              <Button type="submit" variant="secondary" disabled={!ok || !!busy} className="mt-auto w-full">{button(n)}</Button>
            </form>
          </li>
        </ul>
        {more}
      </>
    );
  }
  const shown = "flex h-9 items-center gap-1.5 rounded-[.625rem] border border-[var(--pgx-card-border)] bg-surface-2 px-3 text-sm font-semibold tabular-nums text-slate-900";
  return (
    <>
      {packs.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
          {packs.map((p) => {
            const q = quote(plan, p.credits);
            return (
              <li key={p.credits} className={cx("flex flex-col items-center gap-3 text-center", frame(p.popular))}>
                <span className={cx("flex h-6 items-center", !p.popular && "max-sm:hidden")}>{p.popular && <Badge tone="blue">{MOST.link}</Badge>}</span>
                <p><span className="block text-3xl font-bold tabular-nums text-slate-900">{num(p.credits)}</span><span className="text-sm text-slate-600">link building credits</span></p>
                {q && <p><span className="block text-lg font-semibold tabular-nums text-slate-900">{price(q.total)}</span><span className="text-xs text-slate-500">{rate(q.each, plan.currency)} per credit</span></p>}
                {!!p.bonus && <p className="text-xs font-semibold text-brand-700">Bonus: {countOf(p.bonus, "audit")}</p>}
                <Button type="button" variant={p.popular ? "primary" : "secondary"} className="mt-auto w-full" disabled={!!busy} onClick={() => buy(p.credits)} aria-label={`${verb} ${countOf(p.credits, "link")}`}>{button(p.credits)}</Button>
              </li>
            );
          })}
        </ul>
      )}
      <form className={cx(box, "p-5", packs.length > 0 && "mt-4")} onSubmit={(e) => { e.preventDefault(); if (ok) buy(n); }}>
        <p className="text-sm font-semibold text-slate-900">{packs.length ? "Or buy a custom amount" : "Choose an amount"}</p>
        {tiers.length > 1 && <p className="mt-0.5 text-xs text-slate-600">Volume pricing: the more link building credits you buy, the less each one costs.</p>}
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <Field label="Link building credits" className="w-44">{field}</Field>
          {cost && ([["Rate", `${rate(cost.each, plan.currency)}/credit`], ["Total", price(cost.total)]] as const).map(([label, value]) => <div key={label} aria-live="polite"><p className="mb-1 text-sm font-medium text-slate-700">{label}</p><p className={shown}>{value}</p></div>)}
          <Button type="submit" disabled={!ok || !!busy}>{button(n)}</Button>
          {wrong}
        </div>
        {tiers.length > 0 && (
          <div className={cx(box, "mt-4 p-4")}>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[.06em] text-slate-500">Volume pricing tiers</p>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(6.25rem,1fr))]">
              {tiers.map((x, i) => (
                <li key={x.from} aria-current={x === tier || undefined} className={cx("rounded-lg border px-2.5 py-2 text-sm", x === tier ? "border-brand-600 bg-brand-50/60" : "border-[var(--pgx-card-border)]")}>
                  <span className="block text-xs text-slate-600">{tierRange(plan, i)} credits</span><span className="font-semibold tabular-nums text-slate-900">{rate(x.price, plan.currency)}/credit</span>
                </li>
              ))}
            </ul>
            {next && <p className="mt-3 text-sm text-slate-600">Add <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => setTyped(String(next.from))}>{countOf(next.more, "link").replace(" link", " more link")}</button> to drop your rate to {rate(next.price, plan.currency)}/credit on the whole order.</p>}
          </div>
        )}
      </form>
      {more}
    </>
  );
}

/** A promo code for the orders below it. The server checks it again when the order is made. */
function PromoCode({ unit, amount, promo, onChange }: { unit: CreditUnit; amount: number; promo: { code: string; percent: number } | null; onChange: (promo: { code: string; percent: number } | null) => void }) {
  const [open, setOpen] = useState(false), [code, setCode] = useState(""), [bad, setBad] = useState(""), [busy, setBusy] = useState(false);
  if (promo) return <p role="status" className="text-sm text-slate-700"><b className="font-semibold text-emerald-700">{promo.code}: {promo.percent}% off</b> these prices. <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => { onChange(null); setCode(""); }}>Remove</button></p>;
  if (!open) return <button type="button" className="text-sm font-medium text-brand-700 hover:underline" onClick={() => setOpen(true)}>Have a promo code?</button>;
  const apply = async () => {
    setBusy(true); setBad("");
    const r = await tryPromo({ unit, amount: String(amount), promo: code }).catch(() => ({ ok: false as const, error: "PitchGix could not be reached. Try again." }));
    setBusy(false);
    if (r.ok) onChange({ code: code.trim().toUpperCase(), percent: r.percent }); else setBad(r.error);
  };
  return (
    <form className="max-w-full" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void apply(); }}>
      <span className="flex gap-2"><Input value={code} onChange={(e) => { setCode(e.target.value); setBad(""); }} maxLength={24} autoFocus autoComplete="off" aria-label="Promo code" placeholder="Promo code" className="w-44 min-w-0 font-mono uppercase" /><Button type="submit" variant="secondary" disabled={busy || !code.trim()}>Apply</Button></span>
      <Problem text={bad} />
    </form>
  );
}

/** Opens Stripe's page that saves a card. */
export function AddCard({ replace }: { replace: boolean }) {
  const { busy, error, go } = useGo();
  return <div><Button type="button" variant={replace ? "secondary" : "primary"} disabled={!!busy} onClick={() => go(addCard)}>{busy ? "Opening…" : replace ? "Use another card" : "Add card"}</Button><Problem text={error} /></div>;
}

/** The automatic top-up: when, how many, and who pays. */
export function AutoTopUpForm({ plan, card, pay }: { plan: CreditPlan; card: string | null; pay: boolean }) {
  const { auto } = plan, [add, setAdd] = useState(String(auto.add)), [byCard, setByCard] = useState(auto.charge), [promo, setPromo] = useState(auto.promo);
  const code = plan.promos.find((p) => p.code === promo.trim().toUpperCase()) ?? null;
  const n = Number(add), cost = Number.isInteger(n) && n > 0 && n <= MAX_ORDER ? quote(plan, n) : null, money = (x: number) => formatMoney(x, plan.currency);
  const how = (value: "free" | "card", label: string, hint: string, off = false) => (
    <label className={cx("flex items-start gap-3 rounded-xl border p-3", (value === "card") === byCard ? "border-brand-600 bg-brand-50/40" : "border-[var(--pgx-card-border)]", off ? "opacity-60" : "cursor-pointer")}>
      <input type="radio" name="how" value={value} checked={(value === "card") === byCard} disabled={off} onChange={() => setByCard(value === "card")} className="mt-0.5" />
      <span><span className="block text-sm font-medium text-slate-900">{label}</span><span className="block text-xs text-slate-600">{hint}</span></span>
    </label>
  );
  return (
    <ActionForm action={saveAutoTopUp} className="space-y-5">
      <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium text-slate-800"><input type="checkbox" name="on" defaultChecked={auto.on} />Top up automatically</label>
      <div className="grid items-start gap-x-6 gap-y-4 md:grid-cols-2">
        <Field label="When balance drops below" hint="Below this the page also says Low balance."><Input name="below" type="number" min={1} max={MAX_ORDER} step={1} required defaultValue={auto.below} /></Field>
        <Field label="Add this many link building credits" hint={byCard && cost ? `${rate(cost.each, plan.currency)} per credit at this volume: ${money(withPromo(cost.total, code))} each time${code ? `, with ${code.percent}% off` : ""}.` : "Once each time a campaign uses credits."}><Input name="add" type="number" min={1} max={MAX_ORDER} step={1} required value={add} onChange={(e) => setAdd(e.target.value)} /></Field>
        {pay && <>
          {how("card", card ? `Charge ${card}` : "Charge the saved card", card ? "The credits are added once the bank confirms the payment." : "Add a card under Payment method first.", !card && !byCard)}
          {how("free", "Add them without payment", "For credits your company gives its own team.")}
          {byCard && <Field label="Promo code (optional)" hint="Every automatic charge is reduced by it."><Input name="promo" value={promo} onChange={(e) => setPromo(e.target.value)} maxLength={24} autoComplete="off" className="font-mono uppercase" /></Field>}
        </>}
      </div>
      <div className="flex justify-end"><SubmitButton>Save values</SubmitButton></div>
    </ActionForm>
  );
}

/** The promo codes an admin gives out. */
export function PromoForm({ promos, most }: { promos: Promo[]; most: number }) {
  const [lines, setLines] = useState(() => (promos.length ? promos : [null]).map((p, key) => ({ key, code: p?.code ?? "", percent: p ? String(p.percent) : "", until: p?.until ?? "" })));
  return (
    <ActionForm action={savePromos} className="space-y-3">
      {lines.map((x, i) => (
        <div key={x.key} className="flex flex-wrap items-center gap-2">
          <Input name="promoCode" defaultValue={x.code} maxLength={24} placeholder="LAUNCH20" autoComplete="off" aria-label={`Promo code ${i + 1}`} className="min-w-32 flex-1 font-mono uppercase" />
          <Input name="promoPercent" type="number" min={1} max={90} step={1} defaultValue={x.percent} placeholder="% off" aria-label={`Promo code ${i + 1}: percent off`} className="w-24" />
          <Input name="promoUntil" type="date" defaultValue={x.until} aria-label={`Promo code ${i + 1}: last day (optional)`} title="Last day (optional)" className="w-40" />
          <button type="button" aria-label={`Remove promo code ${i + 1}`} className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900" onClick={() => setLines((all) => all.filter((y) => y.key !== x.key))}><Icon name="x" size={15} /></button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <SubmitButton>Save</SubmitButton>
        {lines.length < most && <Button type="button" variant="ghost" onClick={() => setLines((all) => [...all, { key: Math.max(-1, ...all.map((y) => y.key)) + 1, code: "", percent: "", until: "" }])}><Icon name="plus" size={14} />Add a code</Button>}
      </div>
    </ActionForm>
  );
}

/** Adds credits without a payment, or takes them off the balance again, after a wrong top-up for example. Admins only. */
export function ChangeCredits({ balance, unit }: { balance: number; unit: CreditUnit }) {
  const [open, setOpen] = useState<"add" | "remove" | null>(null), name = `${UNITS[unit].name}s`;
  const note = { label: "Note (optional)", hint: "Shown in the transaction history, which everyone who can open this page can read." }, close = () => setOpen(null);
  return (
    <span className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen("add")} aria-label={`Add ${name} without payment`}>Add free</Button>
      <Button type="button" size="sm" variant="secondary" disabled={balance <= 0} onClick={() => setOpen("remove")} aria-label={`Remove ${name}`}>Remove</Button>
      {open === "add" && <NoteForm title={`Add ${name}`} text="They are added to the team's balance at once. No payment is taken." onClose={close} action={changeCredits} fields={{ how: "add", unit }} submit="Add credits" note={note}>{amountField(unit, UNITS[unit].start)}</NoteForm>}
      {open === "remove" && (
        <NoteForm title={`Remove ${name}`} text={`The team has ${countOf(balance, unit)}.`} onClose={close} action={changeCredits} fields={{ how: "remove", unit }} submit="Remove credits" danger note={note}>
          <Field label="Credits to remove"><Input name="amount" type="number" min={1} max={balance} step={1} required /></Field>
        </NoteForm>
      )}
    </span>
  );
}

/** The credits a campaign still needs, bought in one click. */
export function BuyMissing({ amount, price, admin, pay, campaign }: { amount: number; price: string; admin: boolean; pay: boolean; campaign: string }) {
  const { busy, error, buy, popup } = useBuy("link", admin, pay, campaign);
  return <div><Button type="button" disabled={!!busy} aria-busy={!!busy} onClick={() => buy(amount)}>{busy ? "Opening Stripe…" : `Purchase ${countOf(amount, "link").replace(" link building", "")}${price && ` for ${price}`}`}</Button><Problem text={error} />{popup}</div>;
}

export function Decline({ id, what, name }: { id: string; what: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)} aria-label={`Decline ${what} for ${name}`}>Decline</Button>
      {open && <NoteForm title={`Decline ${what}?`} text={`${name} gets a notification with your reason.`} onClose={() => setOpen(false)} action={declineRequest} fields={{ id }} submit="Decline request" danger note={{ label: "Reason", hint: "The user reads this.", required: true }} />}
    </>
  );
}

/** The packs and prices an admin offers. Both lists grow and shrink here; empty lines are left out when it is saved. */
export function OfferLines({ unit, plan, maxPacks, maxTiers }: { unit: CreditUnit; plan: CreditPlan; maxPacks: number; maxTiers: number }) {
  type Line = { key: number; n: string; price: string; bonus: string };
  const offer = offerOf(plan, unit), { min, max, step } = UNITS[unit];
  const start = (list: { n: number; price: number | null; bonus?: number }[]): Line[] => (list.length ? list : [{ n: null, price: null, bonus: 0 }]).map((x, key) => ({ key, n: x.n === null ? "" : String(x.n), price: x.price === null ? "" : String(x.price), bonus: x.bonus ? String(x.bonus) : "" }));
  const [packs, setPacks] = useState(() => start(offer.packs.map((p) => ({ n: p.credits, price: p.price, bonus: p.bonus }))));
  const [tiers, setTiers] = useState(() => start(offer.tiers.map((x) => ({ n: x.from, price: x.price }))));
  const [popular, setPopular] = useState(() => offer.packs.findIndex((p) => p.popular));
  const list = (kind: "pack" | "tier") => {
    const pack = kind === "pack", lines = pack ? packs : tiers, set = pack ? setPacks : setTiers, most = pack ? maxPacks : maxTiers, name = pack ? "Pack" : "Volume price";
    const edit = (key: number, change: Partial<Line>) => set((all) => all.map((x) => (x.key === key ? { ...x, ...change } : x)));
    return (
      <fieldset className="min-w-0">
        <legend className="text-sm font-semibold text-slate-900">{pack ? "Packs" : "Volume prices"}</legend>
        <p className="mb-3 mt-0.5 text-xs text-slate-500">{pack ? "Leave a price empty to use the volume price, or to show none." : `The price of ${unit === "grid" ? "1,000 credits" : "one credit"}, from this many credits on. Start at ${num(min)}.`}</p>
        <div className="space-y-2">
          {lines.map((x, i) => (
            <div key={x.key} className="flex items-center gap-2">
              <Input name={`${unit}${pack ? "PackCredits" : "TierFrom"}`} type="number" min={min} max={max} step={step} value={x.n} onChange={(e) => edit(x.key, { n: e.target.value })} placeholder={pack ? "Credits" : "From"} aria-label={`${name} ${i + 1}: ${pack ? "credits" : "from how many credits"}`} className="w-0 min-w-0 flex-1" />
              <Input name={`${unit}${pack ? "Pack" : "Tier"}Price`} type="number" min={0.01} step={0.01} value={x.price} onChange={(e) => edit(x.key, { price: e.target.value })} placeholder={pack ? "Price" : "Each"} aria-label={`${name} ${i + 1}: ${pack ? "price of the pack" : "price of one credit"}`} className="w-0 min-w-0 flex-1" />
              {pack && unit === "link" && <Input name="linkPackBonus" type="number" min={0} max={UNITS.audit.max} step={1} value={x.bonus} onChange={(e) => edit(x.key, { bonus: e.target.value })} placeholder="Bonus" title="Audit credits that come with it" aria-label={`Pack ${i + 1}: bonus audit credits`} className="w-0 min-w-0 flex-1" />}
              {pack && <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-600"><input type="radio" name={`${unit}Popular`} value={i} checked={popular === i} onChange={() => setPopular(i)} />{unit === "link" ? "Popular" : "Best"}</label>}
              <button type="button" aria-label={`Remove ${name.toLowerCase()} ${i + 1}`} className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                onClick={() => { set((all) => all.filter((y) => y.key !== x.key)); if (pack) setPopular((p) => (p === i ? -1 : p > i ? p - 1 : p)); }}><Icon name="x" size={15} /></button>
            </div>
          ))}
        </div>
        {lines.length < most && <Button type="button" size="sm" variant="ghost" className="mt-3" onClick={() => set((all) => [...all, { key: Math.max(-1, ...all.map((y) => y.key)) + 1, n: "", price: "", bonus: "" }])}><Icon name="plus" size={14} />{pack ? "Add a pack" : "Add a step"}</Button>}
      </fieldset>
    );
  };
  return <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">{list("pack")}{list("tier")}</div>;
}
