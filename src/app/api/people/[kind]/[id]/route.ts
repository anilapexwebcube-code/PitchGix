// The hover card of a contact or a user, for a signed-in teammate. 404 for anything the viewer may not see.
import { getCurrentUser } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/gmb/tool-request";
import { contactCard, userCard } from "@/lib/people";
import { getSettings } from "@/lib/settings";

export async function GET(_: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params, user = await getCurrentUser();
  if (!user) return jsonError("Your session has ended. Sign in again.", 401);
  if (!user.totpEnabled && (await getSettings()).require2fa) return jsonError("Set up two-step sign-in in your account first.", 403);
  const card = kind === "contact" ? await contactCard(user, id) : kind === "user" ? await userCard(user, id) : null;
  return card ? jsonOk(card) : jsonError("These details are not available.", 404);
}
