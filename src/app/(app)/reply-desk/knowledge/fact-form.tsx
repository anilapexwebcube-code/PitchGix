"use client";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/forms";
import { saveFact } from "../actions";

/** Add / edit form for a fact. After an edit it leaves edit mode (the result shows as a toast). */
export function FactForm({ editing, children }: { editing: boolean; children: ReactNode }) {
  const router = useRouter();
  return (
    <ActionForm action={saveFact} resetOnSuccess={!editing} className="space-y-3"
      onSuccess={editing ? () => router.replace("/reply-desk/knowledge", { scroll: false }) : undefined}>
      {children}
    </ActionForm>
  );
}
