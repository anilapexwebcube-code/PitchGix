"use client";
import { useEffect } from "react";

/** Shows a theme now and remembers it on this device, so the next page has it before it paints (the script in app/layout.tsx). */
export function applyTheme(theme: number | null) {
  const d = document.documentElement;
  if (theme === null) delete d.dataset.look; else d.dataset.look = String(theme);
  try { if (theme === null) localStorage.removeItem("pgx-look"); else localStorage.setItem("pgx-look", String(theme)); } catch { /* private mode */ }
}

/** Brings this device in line with the signed-in person's saved theme (a new device, or a shared one). */
export function LookSync({ theme, version }: { theme: number | null; version: string }) {
  useEffect(() => { applyTheme(theme); document.documentElement.dataset.lookVersion = version; }, [theme, version]);
  return null;
}
