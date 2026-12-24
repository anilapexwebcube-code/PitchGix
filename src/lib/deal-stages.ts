// Stage names and colours, shared by server and client components.
import type { DealStage } from "@/db/schema";

export const STAGES: { key: DealStage; label: string; tone: string; dot: string }[] = [
  { key: "contacted", label: "Contacted", tone: "bg-slate-100 text-slate-700", dot: "bg-slate-400" },
  { key: "replied", label: "Replied", tone: "bg-sky-100 text-sky-800", dot: "bg-sky-500" },
  { key: "price_received", label: "Price received", tone: "bg-indigo-100 text-indigo-800", dot: "bg-indigo-500" },
  { key: "negotiating", label: "Negotiating", tone: "bg-amber-100 text-amber-800", dot: "bg-amber-500" },
  { key: "agreed", label: "Agreed", tone: "bg-teal-100 text-teal-800", dot: "bg-teal-500" },
  { key: "published", label: "Published", tone: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500" },
  { key: "paid", label: "Paid", tone: "border-green-700 bg-green-600 text-white", dot: "bg-green-600" },
  { key: "lost", label: "Lost", tone: "bg-rose-100 text-rose-800", dot: "bg-rose-500" },
];

export const stageInfo = (k: string) => STAGES.find((s) => s.key === k) ?? STAGES[0];
export const OPEN_STAGES: DealStage[] = ["contacted", "replied", "price_received", "negotiating", "agreed", "published"];
export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "AUD", "CAD"] as const;
