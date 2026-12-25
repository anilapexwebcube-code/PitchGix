"use client";
// Email body editor: bold / italic / underline / lists / links, insert-variable menu, HTML source view.
// The HTML goes into a hidden input named `name`, so it works inside a normal <form>.
import { useEffect, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { cx } from "./ui";

export type VariableOption = { key: string; label: string };

function ToolButton({ on, active, title, children }: { on: () => void; active?: boolean; title: string; children: React.ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={on}
      className={cx("grid h-7 min-w-7 place-items-center rounded px-1.5 text-xs font-semibold", active ? "bg-slate-200 text-slate-900" : "text-slate-600 hover:bg-slate-100")}>
      {children}
    </button>
  );
}

export function RichEditor({ name, defaultValue = "", variables = [], onChange, minHeight, label }: {
  name: string; defaultValue?: string; variables?: VariableOption[]; onChange?: (html: string) => void; minHeight?: number;
  /** the name screen readers give the text area */
  label?: string;
}) {
  const [html, setHtml] = useState(defaultValue);
  const [source, setSource] = useState(false);
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: null, target: null } }, heading: { levels: [2] }, codeBlock: false, code: false })],
    content: defaultValue,
    immediatelyRender: false,
    ...(label ? { editorProps: { attributes: { role: "textbox", "aria-multiline": "true", "aria-label": label } } } : {}),
    onUpdate: ({ editor }) => { const h = editor.getHTML(); setHtml(h); onChange?.(h); },
  });
  useEffect(() => { onChange?.(defaultValue); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const insert = (key: string) => {
    const token = key === "first_name" ? "{{first_name|there}}" : `{{${key}}}`;
    if (source) { const next = html + token; setHtml(next); onChange?.(next); return; }
    editor?.chain().focus().insertContent(token).run();
  };
  const setLink = (ed: Editor) => {
    const prev = ed.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link address (https://…). Leave empty to remove the link.", prev || "https://");
    if (url === null) return;
    if (!url.trim()) ed.chain().focus().extendMarkRange("link").unsetLink().run();
    else ed.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  };

  return (
    <div className="om-editor overflow-hidden rounded-lg border border-slate-300 bg-surface shadow-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
      <input type="hidden" name={name} value={html} />
      <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50 px-2 py-1">
        {editor && !source && (
          <>
            <ToolButton title="Bold" active={editor.isActive("bold")} on={() => editor.chain().focus().toggleBold().run()}>B</ToolButton>
            <ToolButton title="Italic" active={editor.isActive("italic")} on={() => editor.chain().focus().toggleItalic().run()}><i>I</i></ToolButton>
            <ToolButton title="Underline" active={editor.isActive("underline")} on={() => editor.chain().focus().toggleUnderline().run()}><u>U</u></ToolButton>
            <ToolButton title="Bulleted list" active={editor.isActive("bulletList")} on={() => editor.chain().focus().toggleBulletList().run()}>• List</ToolButton>
            <ToolButton title="Numbered list" active={editor.isActive("orderedList")} on={() => editor.chain().focus().toggleOrderedList().run()}>1. List</ToolButton>
            <ToolButton title="Link" active={editor.isActive("link")} on={() => setLink(editor)}>Link</ToolButton>
          </>
        )}
        <div className="ml-auto flex items-center gap-1">
          {variables.length > 0 && (
            <select aria-label="Insert variable" value="" onChange={(e) => { if (e.target.value) insert(e.target.value); }}
              className="h-7 rounded-md border border-slate-300 bg-surface pl-2 text-xs text-slate-700">
              <option value="">+ Insert variable</option>
              {variables.map((v) => <option key={v.key} value={v.key}>{v.label}  {`{{${v.key}}}`}</option>)}
            </select>
          )}
          <ToolButton title={source ? "Back to the editor" : "Edit HTML source"} active={source} on={() => {
            if (source) editor?.commands.setContent(html);
            setSource(!source);
          }}>{"</>"}</ToolButton>
        </div>
      </div>
      {source ? (
        <textarea aria-label={label} value={html} onChange={(e) => { setHtml(e.target.value); onChange?.(e.target.value); }}
          className="block w-full resize-y border-0 p-3 font-mono text-xs outline-none" style={{ minHeight: minHeight ?? 220 }} />
      ) : (
        <div style={{ minHeight: minHeight ?? 220 }}><EditorContent editor={editor} /></div>
      )}
    </div>
  );
}
