"use client";
// Google Tag Manager stays in the window after an in-app navigation, so going from a public page to
// the signed-in app (e.g. home → sign in → dashboard) would keep tracking. When the last public layout
// with <Analytics /> unmounts, the next page is loaded afresh, without the tag.
import { useEffect } from "react";

type W = Window & { __pgxAnalytics?: number; google_tag_manager?: unknown };

export function AnalyticsGuard() {
  useEffect(() => {
    const w = window as W;
    w.__pgxAnalytics = (w.__pgxAnalytics ?? 0) + 1;
    return () => {
      w.__pgxAnalytics = (w.__pgxAnalytics ?? 1) - 1;
      // after the navigation commits: another public layout may have mounted in the meantime
      setTimeout(() => {
        if (!w.__pgxAnalytics && w.google_tag_manager) window.location.reload();
      }, 0);
    };
  }, []);
  return null;
}
