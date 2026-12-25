"use client";
// The Description field of a new ticket: bold, italic, two kinds of list and links.
// The email editor (components/rich-editor.tsx) is separate: it writes HTML and has variables and a source view.
import { useImperativeHandle, useState, type ReactNode, type Ref } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Icon } from "@/components/icons";
import { Button, Input, cx } from "@/components/ui";
import { RICH_TEXT, linkAddress } from "./rich-text";

const EXTENSIONS = [StarterKit.configure({
  link: { openOnClick: false, defaultProtocol: "https" },
  underline: false, strike: false, code: false, codeBlock: false, heading: false, blockquote: false, horizontalRule: false, trailingNode: false,
})];

function Tool({ on, active, title, children }: { on: () => void; active: boolean; title: string; children: ReactNode }) {
  return (
    // the text keeps its selection while a button is pressed
    <button type="button" title={title} aria-label={title} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={on}
      className={cx("grid size-8 place-items-center rounded-md text-sm focus-visible:outline-2 focus-visible:outline-brand-500", active ? "bg-brand-100 text-brand-700" : "text-slate-600 hover:bg-slate-200 hover:text-slate-900")}>
      {children}
    </button>
  );
}

/** `ref` gives the form the editor itself, to read the text and to put the cursor in it. */
export function DescriptionEditor({ ref, labelledBy, errorId, placeholder, onInput }: { ref: Ref<Editor | null>; labelledBy: string; /** the id of the message below the field, while there is one */ errorId?: string; placeholder: string; onInput: () => void }) {
  const [address, setAddress] = useState<string | null>(null); // null = the link row is closed
  const [badAddress, setBadAddress] = useState(false);
  // it is only ever drawn in the browser, inside a popup
  const editor = useEditor({
    extensions: EXTENSIONS, immediatelyRender: true, onUpdate: onInput,
    editorProps: { attributes: {
      role: "textbox", "aria-multiline": "true", "aria-labelledby": labelledBy, ...(errorId && { "aria-invalid": "true", "aria-describedby": errorId }),
      class: cx(RICH_TEXT, "min-h-32 px-3 py-2 outline-none"),
    } },
  });
  useImperativeHandle(ref, () => editor, [editor]);
  const now = useEditorState({ editor, selector: ({ editor: e }) => ({
    bold: e.isActive("bold"), italic: e.isActive("italic"), bullets: e.isActive("bulletList"), numbers: e.isActive("orderedList"), link: e.isActive("link"),
    blank: e.state.doc.childCount === 1 && e.state.doc.firstChild?.type.name === "paragraph" && !e.state.doc.firstChild.childCount,
  }) });

  const closeLink = () => { setAddress(null); setBadAddress(false); editor.commands.focus(); };
  const toggleLink = () => { if (address !== null) closeLink(); else setAddress(String(editor.getAttributes("link").href ?? "")); };
  const applyLink = () => {
    const href = linkAddress(address ?? "");
    if (!href) { setBadAddress(true); return; }
    // with nothing selected the address itself becomes the text; the space after it is not part of the link
    if (editor.state.selection.empty && !now.link) editor.commands.insertContent([{ type: "text", text: address!.trim(), marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]);
    else editor.chain().extendMarkRange("link").setLink({ href }).run();
    closeLink();
  };
  const removeLink = () => { editor.chain().extendMarkRange("link").unsetLink().run(); closeLink(); };

  return (
    <div className="overflow-hidden rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface shadow-[0_1px_2px_rgb(15_23_42/.04)] transition-[border-color,box-shadow] focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-100">
      <div role="group" aria-label="Text formatting" className="flex flex-wrap items-center gap-1 border-b border-line bg-surface-2 px-1.5 py-1">
        <Tool title="Bold (Ctrl+B)" active={now.bold} on={() => editor.chain().focus().toggleBold().run()}><b>B</b></Tool>
        <Tool title="Italic (Ctrl+I)" active={now.italic} on={() => editor.chain().focus().toggleItalic().run()}><i className="font-serif text-base font-semibold leading-none">I</i></Tool>
        <span aria-hidden className="mx-1 h-5 w-px bg-slate-300" />
        <Tool title="Bullet list" active={now.bullets} on={() => editor.chain().focus().toggleBulletList().run()}><Icon name="lists" size={16} /></Tool>
        <Tool title="Numbered list" active={now.numbers} on={() => editor.chain().focus().toggleOrderedList().run()}><Icon name="listNumbers" size={16} /></Tool>
        <span aria-hidden className="mx-1 h-5 w-px bg-slate-300" />
        <Tool title="Link" active={now.link || address !== null} on={toggleLink}><Icon name="link" size={16} /></Tool>
      </div>
      {address !== null && (
        <div className="border-b border-line bg-surface-2 px-2.5 py-2">
          <div className="flex flex-wrap gap-2">
            <Input autoFocus type="url" value={address} onChange={(e) => { setAddress(e.target.value); setBadAddress(false); }} aria-label="Link address" aria-invalid={badAddress} aria-describedby={badAddress ? "ticket-link-error" : undefined} placeholder="https://example.com" className="h-8 min-w-0 flex-1 basis-full sm:basis-44"
              onKeyDown={(e) => {
                // Enter would send the ticket, and Escape would close the whole form
                if (e.key === "Enter") { e.preventDefault(); applyLink(); }
                else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeLink(); }
              }} />
            <Button type="button" size="sm" onClick={applyLink}>{now.link ? "Update link" : "Add link"}</Button>
            <Button type="button" size="sm" variant="secondary" onClick={now.link ? removeLink : closeLink}>{now.link ? "Remove link" : "Cancel"}</Button>
          </div>
          {badAddress && <p id="ticket-link-error" className="mt-1 text-xs font-medium text-red-700">Enter a web or email address, such as https://example.com.</p>}
        </div>
      )}
      <div className="relative max-h-72 overflow-y-auto">
        {now.blank && <p aria-hidden className="pointer-events-none absolute inset-x-3 top-2 text-sm leading-relaxed text-slate-500">{placeholder}</p>}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
