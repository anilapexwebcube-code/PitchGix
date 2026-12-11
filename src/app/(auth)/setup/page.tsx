import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { userCount } from "@/lib/auth";
import { Skeleton } from "@/components/ui";
import { SetupForm } from "../auth-forms";

export const metadata = { title: "First-time setup" };

async function Gate() {
  await connection();
  if ((await userCount()) > 0) redirect("/login");
  return <SetupForm />;
}

export default function SetupPage() {
  return (
    <>
      <h1 className="text-lg font-semibold text-slate-900">Create the admin account</h1>
      <p className="mb-5 mt-1 text-sm text-slate-500">This is the first account. It can add team members, mailboxes and settings.</p>
      <Suspense fallback={<Skeleton className="h-64" />}><Gate /></Suspense>
    </>
  );
}
