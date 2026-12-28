// The client's side of a link: whether this visitor may open the report, and trying a password.
import "server-only";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { clientIp } from "@/lib/auth";
import { sha256, sign, verify } from "@/lib/crypto";
import { clearFailures, lockedFor, recordFailure } from "@/lib/rate-limit";
import { LINK_TOKEN, linkEnded } from "./rules";
import { linkToday, readGuard, type Guard } from "./store";

const cookieOf = (token: string) => `pgx_link_${sha256(token).slice(0, 16)}`;
const proof = (token: string, g: Guard) => sign(`${token}.${sha256(g.pass)}`, "share-link");

/** May this visitor see the report behind the link? A new password asks everyone again. */
export async function linkState(token: string): Promise<"open" | "locked" | "ended"> {
  if (!LINK_TOKEN.test(token)) return "open"; // no report behind it: the page says so itself
  const g = await readGuard(token);
  if (linkEnded(g.ends, await linkToday())) return "ended";
  if (!g.pass) return "open";
  return verify(`${token}.${sha256(g.pass)}`, "share-link", (await cookies()).get(cookieOf(token))?.value) ? "open" : "locked";
}
export const linkOpen = async (token: string) => (await linkState(token)) === "open";

/** Tries a password. "" = right, and this browser may open the report for 7 days. */
export async function unlock(token: string, typed: string): Promise<string> {
  const g = LINK_TOKEN.test(token) ? await readGuard(token) : null;
  if (!g?.pass) return "";
  const ip = sha256((await clientIp()) ?? "unknown").slice(0, 24), keys = [`share-pass:${sha256(token).slice(0, 24)}:${ip}`, `share-pass-ip:${ip}`];
  const wait = await lockedFor(keys);
  if (wait) return `Too many tries. Wait ${wait} minute${wait === 1 ? "" : "s"}, then try again.`;
  if (!(await bcrypt.compare(typed.trim().toLowerCase().slice(0, 60), g.pass))) {
    await recordFailure(keys[0], { max: 8, windowMin: 15, lockMin: 15 });
    await recordFailure(keys[1], { max: 40, windowMin: 60, lockMin: 60 });
    return "That password is not right. Check it, or ask the person who sent the link.";
  }
  await clearFailures([keys[0]]);
  (await cookies()).set(cookieOf(token), proof(token, g), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 86_400 });
  return "";
}
