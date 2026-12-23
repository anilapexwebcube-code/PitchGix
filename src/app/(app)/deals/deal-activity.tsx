import { Fragment } from "react";
import { desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Textarea, cx, fmtDate } from "@/components/ui";
import { InlineIcon } from "@/components/icons";
import { addDealNote } from "./actions";

export async function DealActivity({ dealId }: { dealId: string }) {
  const items = await db.select({ a: t.dealActivity, user: t.users.name }).from(t.dealActivity)
    .leftJoin(t.users, eq(t.users.id, t.dealActivity.userId))
    .where(eq(t.dealActivity.dealId, dealId)).orderBy(desc(t.dealActivity.createdAt)).limit(100);
  return (
    <div className="space-y-4">
      <ActionForm action={addDealNote} resetOnSuccess className="space-y-2">
        <input type="hidden" name="id" value={dealId} />
        <Textarea name="text" rows={2} placeholder="Add a note (call notes, terms, deadlines…)" />
        <SubmitButton size="sm" variant="secondary">Add note</SubmitButton>
      </ActionForm>
      <ol className="space-y-3 border-l border-slate-200 pl-4">
        {items.map(({ a, user }) => (
          <li key={a.id} className="relative">
            <span className={cx("absolute -left-[21px] top-1.5 size-2.5 rounded-full ring-2 ring-surface",
              a.kind === "price" ? "bg-indigo-500" : a.kind === "stage" ? "bg-amber-500" : a.kind === "reply" ? "bg-sky-500" : a.kind === "note" ? "bg-slate-500" : "bg-emerald-500")} />
            <p className="whitespace-pre-wrap text-sm text-slate-800">{a.kind === "note" ? a.text : a.text.split(" → ").map((x, i) => <Fragment key={i}>{i > 0 && <> <span className="sr-only">to</span><InlineIcon name="arrowRight" className="text-slate-500" /> </>}{x}</Fragment>)}</p>
            <p className="text-xs text-slate-400">{fmtDate(a.createdAt)} · {user ?? "PitchGix"}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
