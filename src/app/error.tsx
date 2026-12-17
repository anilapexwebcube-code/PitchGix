"use client";
import { ProblemPage } from "@/components/problem-page";

export default function RootError({ error }: { error: unknown }) {
  return <ProblemPage error={error} />;
}
