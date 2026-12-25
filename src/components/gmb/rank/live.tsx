"use client";
// Buttons and watchers that need the browser: mark alerts read, and refresh the page when the first read is done.
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markAction, readingState } from "@/app/(app)/gmb/rank-alerts/actions";
import { toast } from "@/components/toast";
import { Icon } from "@/components/icons";
import { buttonClass } from "@/components/ui";

export function MarkRead({ id, tracker, read, label }: { id?: string; tracker?: string; read: boolean; label: string }) {
  const [busy, go] = useTransition();
  return <button type="button" disabled={busy} className={buttonClass(id ? "ghost" : "secondary", "sm")} onClick={() => go(async () => { const r = await markAction({ id, tracker }, read).catch(() => null); if (!r?.ok) toast.error(r?.error ?? "We couldn't reach the server. Try again."); })}>{!id && <Icon name="check" size={14} />}{label}</button>;
}

/** Asks every 4 seconds whether the history is there, for ten minutes at most. */
export function WaitForHistory({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    let timer = 0, n = 0, gone = false;
    const ask = async () => {
      if (gone) return;
      const s = document.hidden ? null : await readingState(id).catch(() => null);
      if (gone) return;
      if (s && !s.reading) return router.refresh();
      if (++n < 150) timer = window.setTimeout(ask, 4000);
    };
    timer = window.setTimeout(ask, 2500);
    return () => { gone = true; clearTimeout(timer); };
  }, [id, router]);
  return null;
}
