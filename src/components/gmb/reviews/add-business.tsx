"use client";
// Adds a business to the inbox by its name, from the same Google suggestions as the other tools.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui";
import { ShimmerText } from "@/components/premium";
import { toast } from "@/components/toast";
import { usePlaceSuggest } from "@/components/gmb/place-suggest";
import { addBusinessAction } from "@/app/(app)/gmb/reviews/actions";
import { useRun } from "./shared";

export function AddBusiness({ className }: { className?: string }) {
  const [q, setQ] = useState("");
  const router = useRouter();
  const { busy, run } = useRun();
  const suggest = usePlaceSuggest({
    term: q.trim(), enabled: !busy,
    onPick: async (p) => {
      const r = await run("add", () => addBusinessAction(p.placeId, p.name, p.address));
      if (!r) return;
      setQ("");
      toast.success(r.already ? `${p.name} is already in your list.` : `${p.name} added. Now read its reviews.`);
      router.push(`/gmb/reviews/${r.id}`);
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
