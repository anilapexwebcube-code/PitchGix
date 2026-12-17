// "Sign in" for visitors, "Open dashboard" for someone who is already signed in.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { homeFor } from "@/lib/tools";

type Props = { className?: string; signIn?: string; icon?: ReactNode };

const SignIn = ({ className, signIn = "Sign in", icon }: Props) => <Link className={className} href="/login">{signIn}{icon && <> {icon}</>}</Link>;

async function Enter(p: Props) {
  let home: string | null = null;
  try {
    const u = await getCurrentUser();
    home = u && homeFor(u.tools);
  } catch (e) {
    unstable_rethrow(e);
    // the public page stays up when the database does not answer
    console.error("landing page: session check", e);
  }
  if (!home) return <SignIn {...p} />;
  return <Link className={p.className} href={home}>Open dashboard{p.icon && <> {p.icon}</>}</Link>;
}

export function EnterLink(p: Props) {
  return <Suspense fallback={<SignIn {...p} />}><Enter {...p} /></Suspense>;
}
