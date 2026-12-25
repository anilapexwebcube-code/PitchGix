import { getCurrentUser } from "@/lib/auth";
import { findUsers } from "@/lib/users/list";

/** The "Viewing" picker's user search. Admins only. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (user?.role !== "admin") return Response.json({ message: "Only an admin can do this." }, { status: 403 });
  return Response.json(await findUsers(user, new URL(request.url).searchParams.get("q") ?? ""), { headers: { "cache-control": "private, no-store" } });
}
