"use server";
import { unstable_rethrow } from "next/navigation";
import { audit, requireAnyTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { isUuid } from "@/lib/scope";
import { BUSINESS_TOOLS } from "@/lib/tools";
import { saveFilters } from "@/lib/gmb/birdeye/list";
import type { SavedFilter } from "@/lib/gmb/birdeye/types";
import { addWorkspace, deleteWorkspace, moveBusiness, renameWorkspace } from "@/lib/gmb/birdeye/workspaces";
import { linkedProfile, removeProfile } from "@/lib/gmb/gbp";
import type { ActionResult } from "@/components/forms";

const user = () => requireAnyTool(BUSINESS_TOOLS);

/** Saves the user's whole list of filters. The rules are checked again on the server. */
export async function saveMyFilters(list: SavedFilter[]): Promise<{ ok: true; filters: SavedFilter[] } | { ok: false; error: string }> {
  const u = await user();
  let filters: SavedFilter[] = [];
  try { filters = await saveFilters(u.id, list); } catch (e) {
    unstable_rethrow(e);
    const known = e instanceof Error && !("severity" in e) && !/^failed query/i.test(e.message);
    if (!known) console.error("[birdeye] filters", e);
    return { ok: false, error: known ? (e as Error).message : "The filter could not be saved. Try again." };
  }
  return { ok: true, filters };
}

export async function createWorkspace(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await user();
  return run(async () => { await addWorkspace(u, str(f, "name")); await audit(u.id, "gmb.workspace.create", { name: str(f, "name").slice(0, 60) }); return "Workspace made."; });
}
export async function changeWorkspace(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await user();
  return run(async () => { await renameWorkspace(u, str(f, "id"), str(f, "name")); return "Name changed."; });
}
export async function removeWorkspace(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await user();
  return run(async () => { const name = await deleteWorkspace(u, str(f, "id")); await audit(u.id, "gmb.workspace.delete", { name }); return "Workspace deleted. Its businesses are still in your list."; });
}
export async function putInWorkspace(clientId: string, workspaceId: string): Promise<ActionResult> {
  const u = await user();
  return run(async () => { await moveBusiness(u, String(clientId), String(workspaceId)); });
}

/** Stops watching a profile: it is unticked on Business accounts. The business and its work stay. */
export async function stopWatching(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await user();
  return run(async () => {
    const id = str(f, "id"), p = isUuid(id) ? await linkedProfile(u, id) : null;
    if (!p) throw new Error("That profile is not connected any more.");
    await removeProfile(p.connection, p.location);
    await audit(u.id, "gbp.stop_watching", { business: id });
    return "PitchGix no longer watches this profile.";
  });
}
