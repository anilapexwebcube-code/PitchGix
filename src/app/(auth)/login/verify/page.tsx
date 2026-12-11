import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { readMfaPending } from "@/lib/auth";
import { Skeleton } from "@/components/ui";
import { VerifyForm } from "../../auth-forms";

export const metadata = { title: "Two-step sign-in" };

async function Gate() {
  await connection();
  if (!(await readMfaPending())) redirect("/login");
  return <VerifyForm />;
}

export default function VerifyPage() {
  return (
    <>
      <h1 className="text-lg font-semibold text-slate-900">Two-step sign-in</h1>
      <p className="mb-5 mt-1 text-sm text-slate-500">Enter the 6-digit code from your authenticator app.</p>
      <Suspense fallback={<Skeleton className="h-40" />}><Gate /></Suspense>
    </>
  );
}
