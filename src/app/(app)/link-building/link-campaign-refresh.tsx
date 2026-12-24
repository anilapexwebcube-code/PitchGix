"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function LinkCampaignRefresh() {
  const router = useRouter();

  useEffect(() => {
    let refreshedAt = 0;
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - refreshedAt < 1_000) return;
      refreshedAt = Date.now();
      router.refresh();
    };
    const interval = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);

  return null;
}
