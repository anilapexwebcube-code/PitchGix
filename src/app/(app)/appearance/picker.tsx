"use client";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { applyTheme } from "@/components/look/look-sync";
import { Thumbnail } from "@/components/look/preview";
import { useDarkMode } from "@/components/premium";
import { toast } from "@/components/toast";
import { Badge, cx } from "@/components/ui";
import { ACCENTS, FONTS, type Look } from "@/lib/look/theme";
import { pickTheme } from "./actions";

/** The three themes as cards. A click shows the theme at once and keeps it for this person only. */
export function ThemePicker({ themes, fallback, mine }: { themes: Look[]; fallback: number; mine: number | null }) {
  const dark = useDarkMode();
  const [picked, setPicked] = useState(mine), [busy, start] = useTransition();
  const on = picked ?? fallback;
  const pick = (i: number) => {
    if (i === on || busy) return;
    const before = picked;
    setPicked(i); applyTheme(i);
    start(async () => {
      const r = await pickTheme(i).catch(() => null);
      if (r?.ok) return;
      setPicked(before); applyTheme(before);
      toast.error(r?.error ?? "The theme could not be saved. Check your connection and try again.");
    });
  };
  return (
    <div role="group" aria-label="Theme" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {themes.map((t, i) => (
        <button key={i} type="button" aria-pressed={i === on} onClick={() => pick(i)}
          className={cx("pgx-press rounded-2xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500", i === on ? "border-brand-600 bg-[var(--pgx-selected)] ring-1 ring-brand-600" : "border-[var(--pgx-card-border)] bg-surface hover:border-brand-500")}>
          <Thumbnail look={t} dark={dark} />
          <span className="mt-3 flex items-center gap-2 px-1">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-slate-900">{t.name}</span>
              <span className="block truncate text-xs text-slate-600">{FONTS[t.font].label} font, {t.accent in ACCENTS ? ACCENTS[t.accent as keyof typeof ACCENTS].label : "own colour"}</span>
            </span>
            {i === fallback && <Badge>Default</Badge>}
            <span className={cx("grid size-6 shrink-0 place-items-center rounded-full", i === on ? "bg-btn text-btn-fg" : "border border-slate-300")}>{i === on && <Icon name="check" size={14} strokeWidth={3} />}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
