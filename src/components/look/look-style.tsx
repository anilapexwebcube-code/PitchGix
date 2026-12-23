import { createHash } from "node:crypto";
import { getLook } from "@/lib/look/store";
import { lookCss } from "@/lib/look/theme";

/**
 * The chosen theme's style sheet, for the layouts that follow it: the app (every theme a person may pick) and
 * sign-in and client reports (the workspace's default only). A plain <style>: it leaves with its layout, so the
 * public website keeps its own design. The text is made only from checked values (src/lib/look/theme.ts).
 */
export async function LookStyle({ show }: { show: "all" | "default" }) {
  const w = await getLook();
  return <style dangerouslySetInnerHTML={{ __html: lookCss(w.themes, w.fallback, show === "all" && w.choose ? "all" : "default") }} />;
}

/** Changes whenever the style sheet does, so effects that copied its colours read them again. */
export async function lookVersion() {
  const w = await getLook();
  return createHash("sha256").update(JSON.stringify([w.themes, w.fallback, w.choose])).digest("hex").slice(0, 12);
}
