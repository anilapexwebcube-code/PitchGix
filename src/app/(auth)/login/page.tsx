import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { userCount } from "@/lib/auth";
import { Skeleton } from "@/components/ui";
import { LoginForm } from "../auth-forms";

export const metadata = { title: "Sign in" };

async function NeedsSetup() {
  await connection();
  if ((await userCount()) === 0) redirect("/setup");
  return null;
}

export default function LoginPage() {
  return (
    <>
      <h1 className="text-lg font-semibold text-slate-900">Sign in</h1>
      <p className="mb-5 mt-1 text-sm text-slate-500">Use the account your admin created for you.</p>
      <Suspense fallback={null}><NeedsSetup /></Suspense>
      <Suspense fallback={<Skeleton className="h-40" />}><LoginForm /></Suspense>
    </>
  );
}
