import { handleSearchPlaces } from "@/lib/gmb/handlers/search-places";
import { ALLOWANCES, spendAllowance } from "@/lib/gmb/tool-allowance";

export function POST(request: Request) {
  return handleSearchPlaces(request, () => spendAllowance(ALLOWANCES.placeSearch));
}
