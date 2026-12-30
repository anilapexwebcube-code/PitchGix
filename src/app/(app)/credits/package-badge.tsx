// The state of a team's monthly package in one word, or its price while it goes on.
import { Badge } from "@/components/ui";
import { active, type Account } from "@/lib/link-building/credit-accounts";
import { formatMoney } from "@/lib/price";

export function PackageBadge({ x, name = false }: { x: Account; /** with the name of the package in it */ name?: boolean }) {
  const p = x.package;
  if (!p) return null;
  const on = active(x), word = !on ? "Not paid" : !p.price ? "Given" : x.renews ? `${formatMoney(p.price, p.currency)} a ${p.yearly ? "year" : "month"}` : "Cancelled";
  return <Badge tone={!on ? "red" : !p.price ? "violet" : x.renews ? "green" : "amber"} dot>{name ? `${p.name}: ${word.toLowerCase()}` : word}</Badge>;
}
