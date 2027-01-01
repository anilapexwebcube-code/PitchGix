"use client";
// Search and filters above the purchase cards. The address holds them, so Back, a reload and a shared link keep them.
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import { Input, Select, cx } from "@/components/ui";
import { NO_FILTER, PAY, PAY_KEYS, WHEN, filterParams, isFiltered, type PayStatus, type PurchaseFilter, type When } from "@/lib/purchases/filter";

type Buyer = { id: string; name: string; email: string };
const CREDITS = { link: "Link building credits", audit: "Audit credits", grid: "Grid credits" } as const;
const productName = (p: string) => (p === "package" ? "All packages" : p.startsWith("package:") ? `${p.slice(8)} package` : CREDITS[p as keyof typeof CREDITS]);

function Pick({ icon, label, value, onChange, children }: { icon: IconName; label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <span className="relative block min-w-0">
      <Icon name={icon} size={15} className={cx("pointer-events-none absolute left-2.5 top-1/2 z-10 -translate-y-1/2", value ? "text-brand-600" : "text-slate-500")} />
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cx("w-full truncate !pl-8 !pr-7 !text-[0.8125rem]", value && "border-brand-500 font-medium")}>{children}</Select>
    </span>
  );
}

export function PurchaseFilters({ filter, keep, buyers, packages, children }: {
  filter: PurchaseFilter; /** the other settings in the address: those of the log below */ keep: Record<string, string>; buyers: Buyer[]; packages: string[]; /** the results; dimmed while new ones are read */ children: ReactNode;
}) {
  const router = useRouter(), [loading, start] = useTransition();
  const key = JSON.stringify(filter), [seen, setSeen] = useState(key), [f, setF] = useState(filter), [q, setQ] = useState(filter.q);
  // the address changed, for example with Back
  if (seen !== key) { setSeen(key); setF(filter); if (filter.q !== f.q) setQ(filter.q); }
  // what was asked for last, so a second change made before the answer does not undo the first
  const want = useRef(filter), typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { if (!typing.current) want.current = filter; }, [filter]);
  useEffect(() => () => clearTimeout(typing.current), []);

  const go = (change: Partial<PurchaseFilter>) => {
    clearTimeout(typing.current);
    typing.current = undefined;
    const next = { ...want.current, page: 1, ...change }, s = new URLSearchParams({ ...keep, ...filterParams(next) });
    want.current = next;
    setF(next);
    start(() => router.replace(s.size ? `/activity?${s}` : "/activity", { scroll: false }));
  };
  const search = (text: string) => {
    setQ(text);
    clearTimeout(typing.current);
    typing.current = setTimeout(() => go({ q: text.trim() }), 350);
  };
  const clear = () => { setQ(""); go(NO_FILTER); };

  const buyer = buyers.find((b) => b.id === f.buyer);
  const chips: [label: string, off: Partial<PurchaseFilter>][] = [];
  if (f.q) chips.push([`"${f.q}"`, { q: "" }]);
  if (f.when) chips.push([f.when !== "custom" ? WHEN[f.when] : f.from || f.to ? `${f.from || "Start"} to ${f.to || "today"}` : "Pick dates", { when: "", from: "", to: "" }]);
  if (f.buyer) chips.push([buyer?.name ?? "One customer", { buyer: "" }]);
  if (f.product) chips.push([productName(f.product), { product: "" }]);
  if (f.pay) chips.push([PAY[f.pay].label, { pay: "" }]);

  return (
    <>
      <div role="search" aria-label="Purchases" className="space-y-3 border-b border-line px-4 py-3 sm:px-5">
        <div className="grid grid-cols-2 gap-2 @min-[60rem]:grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(0,1fr))]">
          <span className="relative col-span-2 block min-w-0 @min-[60rem]:col-span-1">
            <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-slate-500" />
            <Input type="search" value={q} onChange={(e) => search(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") go({ q: q.trim() }); }} maxLength={100} placeholder="Customer, email or product" aria-label="Search purchases" className="w-full !pl-9" />
          </span>
          <Pick icon="calendar" label="Date" value={f.when} onChange={(v) => go({ when: v as When | "", from: "", to: "" })}>
            <option value="">Any date</option>{Object.entries(WHEN).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
          </Pick>
          <Pick icon="user" label="Customer" value={f.buyer} onChange={(v) => go({ buyer: v })}>
            <option value="">All customers</option>
            {f.buyer && !buyer && <option value={f.buyer}>One customer</option>}
            {buyers.map((b) => <option key={b.id} value={b.id}>{b.name}{buyers.some((x) => x !== b && x.name === b.name) ? ` (${b.email})` : ""}</option>)}
          </Pick>
          <Pick icon="layers" label="Product" value={f.product} onChange={(v) => go({ product: v })}>
            <option value="">All products</option>
            <optgroup label="Credits">{Object.entries(CREDITS).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</optgroup>
            <optgroup label="Packages"><option value="package">All packages</option>{[...new Set([...packages, ...(f.product.startsWith("package:") ? [f.product.slice(8)] : [])])].map((p) => <option key={p} value={`package:${p}`}>{p} package</option>)}</optgroup>
          </Pick>
          <Pick icon="dollar" label="Payment status" value={f.pay} onChange={(v) => go({ pay: v as PayStatus | "" })}>
            <option value="">Any status</option>{PAY_KEYS.map((k) => <option key={k} value={k}>{PAY[k].label}</option>)}
          </Pick>
        </div>
        {f.when === "custom" && (
          <div className="grid max-w-md grid-cols-2 gap-2 text-xs font-medium text-slate-600">
            <label className="min-w-0">From<Input type="date" value={f.from} max={f.to || undefined} onChange={(e) => go({ from: e.target.value })} className="mt-1 w-full" /></label>
            <label className="min-w-0">To<Input type="date" value={f.to} min={f.from || undefined} onChange={(e) => go({ to: e.target.value })} className="mt-1 w-full" /></label>
          </div>
        )}
        {isFiltered(f) && (
          <div className="flex flex-wrap items-center gap-2">
            {chips.map(([label, off]) => (
              <button key={label} type="button" onClick={() => { if ("q" in off) setQ(""); go(off); }} aria-label={`Remove the filter ${label}`}
                className="pgx-press inline-flex max-w-full items-center gap-1.5 rounded-full border border-brand-500/50 bg-brand-50 py-0.5 pl-2.5 pr-2 text-xs font-medium text-brand-800 hover:border-brand-500 dark:text-brand-300">
                <span className="truncate">{label}</span><Icon name="x" size={12} strokeWidth={2.4} />
              </button>
            ))}
            <button type="button" onClick={clear} className="text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline">Clear all</button>
          </div>
        )}
      </div>
      <div aria-busy={loading} className={cx("transition-opacity duration-200", loading && "opacity-50")}>{children}</div>
    </>
  );
}
