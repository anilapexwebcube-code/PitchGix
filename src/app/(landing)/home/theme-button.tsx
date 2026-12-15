"use client";
// Light / dark switch for the landing page. Same saved setting ("pgx-theme") as the app.

export function ThemeButton() {
  const flip = () => {
    const dark = document.documentElement.classList.toggle("dark");
    try { localStorage.setItem("pgx-theme", dark ? "dark" : "light"); } catch { /* private mode */ }
  };
  return (
    <button className="icon-btn" type="button" onClick={flip} aria-label="Switch light or dark mode" title="Light / dark mode">
      <svg className="sun" width="18" height="18" aria-hidden="true"><use href="#i-sun" /></svg>
      <svg className="moon" width="18" height="18" aria-hidden="true"><use href="#i-moon" /></svg>
    </button>
  );
}
