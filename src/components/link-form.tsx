"use client";
// The words of a link and where it goes: in Compose, templates, campaigns and signatures. It opens in a Pop next to its button.
import { useState } from "react";
import { getMarkRange, type Editor } from "@tiptap/react";
import { linkAddress } from "@/lib/link-address";
import { buttonClass, cx } from "./ui";

export function LinkForm({ editor, close }: { editor: Editor; close: () => void }) {
  const had = (editor.getAttributes("link").href as string | undefined) ?? "";
  // with the cursor in a link, the form is about the whole link
  const [at] = useState(() => { const { from, to, $from } = editor.state.selection; return (had && from === to && getMarkRange($from, editor.schema.marks.link)) || { from, to }; });
  const [before] = useState(() => editor.state.doc.textBetween(at.from, at.to, " "));
  const [text, setText] = useState(before), [url, setUrl] = useState(had);
  const field = "mt-1 h-9 w-full rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-2.5 text-sm font-normal text-slate-900";
  function apply() {
    const href = linkAddress(url), words = text.trim();
    if (!href) return;
    close();
    const c = editor.chain().focus();
    if (before && (!words || words === before.trim())) c.setTextSelection(at).setLink({ href }).run();
    else c.insertContentAt(at, { type: "text", text: words || url.trim(), marks: [{ type: "link", attrs: { href } }] }).run();
  }
  return (
    <form className="w-72 space-y-2.5 p-1.5" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); apply(); }}>
      <label className="block text-xs font-semibold text-slate-500">Text<input value={text} onChange={(e) => setText(e.target.value)} placeholder="Words people click" className={field} /></label>
      <label className="block text-xs font-semibold text-slate-500">Link<input data-autofocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="site.com/page" inputMode="url" autoComplete="off" className={field} /></label>
      <div className="flex gap-2">
        <button type="submit" disabled={!url.trim()} className={cx(buttonClass("primary", "sm"), "flex-1")}>{had ? "Change link" : "Add link"}</button>
        {had && <button type="button" onClick={() => { close(); editor.chain().focus().setTextSelection(at).unsetLink().run(); }} className={buttonClass("secondary", "sm")}>Remove</button>}
        <button type="button" onClick={close} className={buttonClass("secondary", "sm")}>Cancel</button>
      </div>
    </form>
  );
}
