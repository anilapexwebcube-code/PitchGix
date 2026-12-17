"use client";
// An error inside the app: the menu stays, so the user can go on to another page.
import { ProblemPage } from "@/components/problem-page";

export default function AppError({ error }: { error: unknown }) {
  return <ProblemPage error={error} />;
}
