"use client";
// The landing page's map needs this page's own security headers, which the browser applies only on a full page
// load. Reached through an in-app redirect, the page still has the app's headers: load it once more.
import { useEffect } from "react";

export function FullLoad() {
  useEffect(() => {
    // the inline script below runs only when the browser parses this page itself, never on in-app navigation
    if (!("pgxLanding" in window)) window.location.replace("/home");
  }, []);
  return <script dangerouslySetInnerHTML={{ __html: "window.pgxLanding=1" }} />;
}
