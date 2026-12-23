"use client";
// Adds a business to Reviews or Get reviews by its name, from the same Google suggestions as the other tools.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui";
import { ShimmerText } from "@/components/premium";
import { toast } from "@/components/toast";
import { usePlaceSuggest } from "@/components/gmb/place-suggest";
import { addBusinessAction } from "@/app/(app)/gmb/reviews/actions";
import { useRun } from "./shared";

type Add = (placeId: string, name: string, address: string) => Promise<{ ok: true; id: string; already: boolean } | { ok: false; error: string }>;

/** `path`: the tool whose page opens for the business; `action`: that tool's own "add" action. */
export function AddBusiness({ className, path = "/gmb/reviews", action = addBusinessAction, next = "Now read its reviews." }: { className?: string; path?: string; action?: Add; next?: string }) {
  const [q, setQ] = useState("");
  const router = useRouter();
  const { busy, run } = useRun();
  const suggest = usePlaceSuggest({
    term: q.trim(), enabled: !busy,
    onPick: async (p) => {
      const r = await run("add", () => action(p.placeId, p.name, p.address));
      if (!r) return;
      setQ("");
      toast.success(r.already ? `${p.name} is already in your list.` : `${p.name} added. ${next}`);
      router.push(`${path}/${r.id}`);
    },
  });
  return (
    <div className={className}>
      <div className="relative">
        <Input value={q} onChange={(e) => setQ(e.target.value)} disabled={!!busy} placeholder="Add a business: type its name" aria-label="Add a business by name" autoComplete="off" maxLength={200} className="w-full" {...suggest.inputProps} />
        {suggest.list}
      </div>
      {busy && <p role="status" className="mt-1.5 text-xs"><ShimmerText>Adding the business…</ShimmerText></p>}
    </div>
  );
}
