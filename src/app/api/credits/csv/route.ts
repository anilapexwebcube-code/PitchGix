// The transactions of the Credits page as a CSV file, with the same choices and only what the viewer may see there.
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/link-building/links";
import { HOUSE, LinkError } from "@/lib/link-building/credit-accounts";
import { UNIT_KEYS, unitsFor } from "@/lib/link-building/credit-plan";
import { allTransactions, historyOf, holderOf, pickAccount, readShow } from "@/lib/link-building/credits";
import { userNames } from "@/lib/owners";
import { getSettings } from "@/lib/settings";
import { KIND, UNIT } from "@/lib/link-building/credit-labels";

const no = (error: string, status: number) => Response.json({ error }, { status });
export async function GET(req: Request) {
  await connection();
  const user = await getCurrentUser(), q = new URL(req.url).searchParams;
  if (!user) return no("Sign in again, then try once more.", 401);
  if (!unitsFor(user.tools).length || (!user.totpEnabled && (await getSettings()).require2fa)) return no("You cannot open the credits.", 403);
  try {
    const x = await pickAccount(user, q.get("account") ?? ""), all = user.role === "admin";
    const rows = await allTransactions(historyOf(user, x, q.get("who")), { show: readShow(q.get("show")), units: UNIT_KEYS }), names = all ? await userNames(rows.flatMap((r) => [holderOf(r), r.userId])) : new Map<string, string>();
    const name = (id: string | null, none: string) => (id ? names.get(id) ?? "Removed user" : none);
    const lines = rows.map((r) => [r.createdAt.toISOString(), r.note, UNIT[r.unit], KIND[r.kind].label, ...(all ? [name(holderOf(r), r.accountId === HOUSE ? "Workspace" : "Removed user"), name(r.userId, "Automatic")] : []), String(r.amount), String(r.balance)]);
    return new Response(toCsv([["Date (UTC)", "Description", "Credits", "Type", ...(all ? ["User", "Done by"] : []), "Amount", "Balance"], ...lines]), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="credits-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof LinkError) return no(e.message, e.status);
    throw e;
  }
}
