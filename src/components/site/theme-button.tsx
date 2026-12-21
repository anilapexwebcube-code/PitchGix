"use client";
// Light / dark switch for the public website. Same saved setting ("pgx-theme") as the app.

export function ThemeButton() {
  const flip = () => {
    const dark = document.documentElement.classList.toggle("dark");
    try { localStorage.setItem("pgx-theme", dark ? "dark" : "light"); } catch { /* private mode */ }
  };
  const p = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
  return (
    <button className="icon-btn" type="button" onClick={flip} aria-label="Switch light or dark mode" title="Light / dark mode">
      <svg className="sun" {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      <svg className="moon" {...p}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
    </button>
  );
}
