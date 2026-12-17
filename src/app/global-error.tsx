"use client";
// Errors in the root layout itself: this page replaces it, so it brings its own <html> and styles.
import "./globals.css";
import { ProblemPage } from "@/components/problem-page";

export default function GlobalError({ error }: { error: unknown }) {
  return (
    <html lang="en">
      <body className="min-h-full font-sans"><title>Something went wrong · PitchGix</title><ProblemPage error={error} /></body>
    </html>
  );
}
