import { handleResolveMapsLink } from "@/lib/gmb/handlers/resolve-maps-link";
import { recordRun } from "@/lib/activity";
import { ALLOWANCES, spendAllowance } from "@/lib/gmb/tool-allowance";

export function POST(request: Request) {
  return handleResolveMapsLink(request, () => spendAllowance(ALLOWANCES.mapsLink), (spender, made) => recordRun(spender, "tool.review_link", made));
}
