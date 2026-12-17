"use client";
import { useEffect } from "react";

/** The settings arrive after the page, so a link such as /settings#grid-credits has nothing to jump to at first. */
export function ScrollToHash() {
  useEffect(() => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, []);
  return null;
}
