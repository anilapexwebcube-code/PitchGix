import "server-only";
// The public address of a post's picture. Everything the picture shows is inside the signed link, so nobody can
// make our server draw other words, and Google can fetch it without signing in.
import { sign, verify } from "@/lib/crypto";
import { env } from "@/lib/env";
import type { PostImage } from "./types";

const PURPOSE = "review-post-image";

export function postImagePath(i: PostImage): string {
  const p = Buffer.from(JSON.stringify([i.stars, i.quote, i.name, i.business])).toString("base64url");
  return `/r/post-image/${p}.${sign(p, PURPOSE)}`;
}
export const postImageUrl = (i: PostImage) => `${env.appUrl.replace(/\/$/, "")}${postImagePath(i)}`;

export function readPostImage(token: string): PostImage | null {
  const [p, s] = token.split(".");
  if (!p || !s || p.length > 3000 || !verify(p, PURPOSE, s)) return null;
  try {
    const [stars, quote, name, business] = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as [number, string, string, string];
    return { stars, quote, name, business };
  } catch { return null; }
}
