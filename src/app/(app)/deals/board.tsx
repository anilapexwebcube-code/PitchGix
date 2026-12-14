"use client";
// Kanban board: drag a card to another column to change its stage.
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import type { DealStage } from "@/db/schema";
import { STAGES } from "@/lib/deal-stages";
import { formatMoney, sumByCurrency } from "@/lib/price";
import { cx } from "@/components/ui";
import { moveDeal } from "./actions";

export type BoardDeal = {
  id: string; website: string; stage: DealStage; currency: string; quotedPrice: string | null; finalPrice: string | null;
  client: string; contact: string | null; days: number;
};

export function Board({ deals }: { deals: BoardDeal[] }) {
  const [items, move] = useOptimistic(deals, (cur, m: { id: string; stage: DealStage }) => cur.map((d) => (d.id === m.id ? { ...d, stage: m.stage } : d)));
  const [, start] = useTransition();
  const [over, setOver] = useState<DealStage | null>(null);
  const [error, setError] = useState("");

  const drop = (id: string, stage: DealStage) => {
    setOver(null);
    if (items.find((d) => d.id === id)?.stage === stage) return;
    start(async () => {
      move({ id, stage });
      const r = await moveDeal(id, stage);
      setError(r?.error ?? "");
    });
  };

  return (
    <>
      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((s) => {
          const col = items.filter((d) => d.stage === s.key);
          const total = sumByCurrency(col);
          return (
            <section key={s.key}
              onDragOver={(e) => { e.preventDefault(); setOver(s.key); }}
              onDragLeave={() => setOver((o) => (o === s.key ? null : o))}
              onDrop={(e) => { e.preventDefault(); drop(e.dataTransfer.getData("text/deal"), s.key); }}
              className={cx("flex w-64 shrink-0 flex-col rounded-xl border bg-slate-50 transition-colors", over === s.key ? "border-brand-500 bg-brand-50" : "border-slate-200")}>
              <header className="flex items-center justify-between px-3 pb-2 pt-3">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <span className={cx("size-2 rounded-full", s.dot)} />{s.label}
                  <span className="text-xs font-normal text-slate-400">{col.length}</span>
                </span>
                <span className="text-xs tabular-nums text-slate-500">{total}</span>
              </header>
              <div className="flex min-h-24 flex-col gap-2 px-2 pb-3">
                {col.map((d) => (
                  <Link key={d.id} href={`/deals/${d.id}`} draggable
                    onDragStart={(e) => { e.dataTransfer.setData("text/deal", d.id); e.dataTransfer.effectAllowed = "move"; }}
                    className="cursor-grab rounded-lg border border-slate-200 bg-surface p-3 shadow-sm hover:border-brand-300 active:cursor-grabbing">
                    <p className="truncate text-sm font-medium text-slate-900">{d.website}</p>
                    {d.contact && <p className="truncate text-xs text-slate-500">{d.contact}</p>}
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="font-medium tabular-nums text-slate-800">
                        {d.finalPrice ? formatMoney(d.finalPrice, d.currency) : d.quotedPrice ? <span className="text-slate-500">quoted {formatMoney(d.quotedPrice, d.currency)}</span> : <span className="text-slate-400">no price</span>}
                      </span>
                      <span className="text-slate-400" title="Days in this stage">{d.days}d</span>
                    </div>
                    {d.client && <p className="mt-1 truncate text-xs text-brand-700">{d.client}</p>}
                  </Link>
                ))}
                {!col.length && <p className="px-1 py-4 text-center text-xs text-slate-400">Drop deals here</p>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
