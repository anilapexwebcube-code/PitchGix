"use client";
// The message area of Compose and its formatting bar: fonts, sizes, colours, alignment, lists, indents, quotes, pictures.
// The few extensions TipTap has no part for in this project are written here, as inline styles, which every mail app reads.
import { useEffect, useRef, useState } from "react";
import { EditorContent, Extension, Mark, Node, mergeAttributes, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Icon, type IconName } from "./icons";
import { MenuHead, MenuItem, Pop } from "./pop";
import { buttonClass, cx } from "./ui";

const LOOKS = { color: "color", background: "background-color", font: "font-family", size: "font-size" } as const;
const safe = (v: string) => (/[;{}<>]|url\(|expression/i.test(v) ? null : v);
const TextLook = Mark.create({
  name: "textLook",
  addAttributes() {
    return Object.fromEntries(Object.entries(LOOKS).map(([k, css]) => [k, {
      default: null, parseHTML: (el: HTMLElement) => safe(el.style.getPropertyValue(css)) || null,
      renderHTML: (a: Record<string, string | null>) => (a[k] ? { style: `${css}: ${a[k]}` } : {}),
    }]));
  },
  parseHTML: () => [{ tag: "span", getAttrs: (el) => (Object.values(LOOKS).some((c) => (el as HTMLElement).style.getPropertyValue(c)) ? {} : false) }],
  renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes), 0],
});

const Blocks = Extension.create({
  name: "blockLook",
  addGlobalAttributes: () => [{
    types: ["paragraph", "heading"],
    attributes: {
      align: { default: null, parseHTML: (el) => (/^(center|right)$/.test(el.style.textAlign) ? el.style.textAlign : null), renderHTML: (a) => (a.align ? { style: `text-align: ${a.align}` } : {}) },
      indent: { default: 0, parseHTML: (el) => Math.min(8, Math.round((parseFloat(el.style.marginLeft) || 0) / 40)), renderHTML: (a) => (a.indent ? { style: `margin-left: ${a.indent * 40}px` } : {}) },
    },
  }],
});

const Picture = Node.create({
  name: "picture", group: "inline", inline: true, draggable: true, atom: true,
  addAttributes: () => ({
    src: { default: null }, alt: { default: "" },
    width: { default: null, parseHTML: (el) => el.getAttribute("width"), renderHTML: (a) => (a.width ? { width: a.width } : {}) },
  }),
  parseHTML: () => [{ tag: "img[src]" }],
  renderHTML: ({ HTMLAttributes }) => ["img", mergeAttributes(HTMLAttributes, { style: "max-width: 100%; height: auto" })],
});

export function MailEditor({ html, label, onChange, onReady, onPictures }: {
  html: string; label: string; onChange: (html: string) => void; onReady: (e: Editor | null) => void;
  /** pictures that were pasted or dropped into the text; false = not possible */
  onPictures: (files: File[]) => boolean;
}) {
  const pictures = useRef(onPictures), change = useRef(onChange);
  useEffect(() => { pictures.current = onPictures; change.current = onChange; });
  const take = (list: FileList | null | undefined) => {
    const files = [...(list ?? [])].filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
    return files.length > 0 && files.length === list?.length && pictures.current(files);
  };
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: null, target: null } }, heading: { levels: [2] }, codeBlock: false, code: false }),
      TextLook, Blocks, Picture,
    ],
    content: html, immediatelyRender: false,
    editorProps: {
      attributes: { role: "textbox", "aria-multiline": "true", "aria-label": label, spellcheck: "true" },
      handlePaste: (_v, e) => take(e.clipboardData?.files), handleDrop: (_v, e, _s, moved) => !moved && take(e.dataTransfer?.files),
    },
    onUpdate: ({ editor }) => change.current(editor.getHTML()),
  });
  useEffect(() => { onReady(editor); return () => onReady(null); }, [editor, onReady]);
  return <EditorContent editor={editor} className="om-editor pgx-mail-editor flex flex-1 flex-col" />;
}

const FONTS: [string, string | null][] = [
  ["Sans Serif", null], ["Serif", "serif"], ["Fixed Width", "monospace"], ["Wide", "'arial black', sans-serif"], ["Narrow", "'arial narrow', sans-serif"],
  ["Arial", "arial, sans-serif"], ["Calibri", "calibri, sans-serif"], ["Cambria", "cambria, serif"], ["Comic Sans MS", "'comic sans ms', sans-serif"], ["Courier New", "'courier new', monospace"],
  ["Garamond", "garamond, serif"], ["Georgia", "georgia, serif"], ["Helvetica", "helvetica, arial, sans-serif"], ["Lucida Sans", "'lucida sans unicode', 'lucida grande', sans-serif"], ["Palatino", "'palatino linotype', palatino, serif"],
  ["Tahoma", "tahoma, sans-serif"], ["Times New Roman", "'times new roman', times, serif"], ["Trebuchet MS", "'trebuchet ms', sans-serif"], ["Verdana", "verdana, sans-serif"],
];
const SIZES: [string, string | null][] = [["Small", "11px"], ["Normal", null], ["Large", "18px"], ["Huge", "28px"]];
const COLORS = ["#000000", "#475569", "#94a3b8", "#ffffff", "#b91c1c", "#ea580c", "#ca8a04", "#15803d", "#0f766e", "#1d4ed8", "#7e22ce", "#be185d", "#fecaca", "#fed7aa", "#fef08a", "#bbf7d0", "#99f6e4", "#bfdbfe", "#e9d5ff", "#fbcfe8"];

const tool = "grid h-8 min-w-8 place-items-center rounded-md px-1 text-slate-700 outline-none hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40";
const Tool = ({ label, on, active, disabled, icon, children }: { label: string; on: () => void; active?: boolean; disabled?: boolean; icon?: IconName; children?: React.ReactNode }) => (
  <button type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={on} className={cx(tool, active && "bg-brand-100 text-brand-800")}>
    {icon ? <Icon name={icon} size={17} /> : children}
  </button>
);
const Gap = () => <span className="mx-0.5 h-5 w-px shrink-0 bg-[var(--pgx-card-border)]" aria-hidden />;
const Down = () => <Icon name="chevronDown" size={12} />;

/** Lists move by their own levels, other text by a margin. */
function indent(e: Editor, by: 1 | -1) {
  if (e.isActive("listItem")) { const c = e.chain().focus(); (by > 0 ? c.sinkListItem("listItem") : c.liftListItem("listItem")).run(); return; }
  const type = e.isActive("heading") ? "heading" : "paragraph", now = Number(e.getAttributes(type).indent) || 0;
  e.chain().focus().updateAttributes(type, { indent: Math.max(0, Math.min(8, now + by)) }).run();
}

export function FormatBar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      look: e.getAttributes("textLook") as Partial<Record<keyof typeof LOOKS, string | null>>, align: (e.getAttributes(e.isActive("heading") ? "heading" : "paragraph").align as string | null) ?? "left",
      bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"), ol: e.isActive("orderedList"), ul: e.isActive("bulletList"),
      quote: e.isActive("blockquote"), picture: e.isActive("picture"), undo: e.can().undo(), redo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  const look = (v: Partial<Record<keyof typeof LOOKS, string | null>>) => run().setMark("textLook", v).run();
  const align = (v: string | null) => run().updateAttributes("paragraph", { align: v }).updateAttributes("heading", { align: v }).run();
  const font = FONTS.find(([, v]) => v && s.look.font?.replace(/["']/g, "").toLowerCase() === v.replace(/'/g, ""))?.[0] ?? "Sans Serif";
  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 rounded-2xl border border-[var(--pgx-card-border)] bg-slate-100 px-2 py-1">
      {s.picture && <>
        {([["Small", "200"], ["Best fit", "400"], ["Original size", null]] as const).map(([label, w]) => (
          <button key={label} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => run().updateAttributes("picture", { width: w }).run()} className={cx(tool, "px-2 text-xs font-medium")}>{label}</button>
        ))}
        <Tool label="Remove picture" icon="trash" on={() => run().deleteSelection().run()} /><Gap />
      </>}
      <Tool label="Undo" icon="undo" disabled={!s.undo} on={() => run().undo().run()} />
      <Tool label="Redo" icon="redo" disabled={!s.redo} on={() => run().redo().run()} />
      <Gap />
      <Pop label="Font" keepFocus className={cx(tool, "flex! items-center gap-1 px-2 text-xs font-medium")} trigger={<><span className="max-w-24 truncate">{font}</span><Down /></>}>
        {(close) => FONTS.map(([name, v]) => <MenuItem key={name} active={name === font} onClick={() => { close(); look({ font: v }); }}><span style={{ fontFamily: v ?? "Arial, sans-serif" }}>{name}</span></MenuItem>)}
      </Pop>
      <Pop label="Text size" keepFocus className={cx(tool, "flex! items-center gap-0.5")} trigger={<><span aria-hidden className="text-[0.95rem] font-semibold"><span className="text-[0.7rem]">T</span>T</span><Down /></>}>
        {(close) => SIZES.map(([name, v]) => <MenuItem key={name} active={(s.look.size ?? null) === v} onClick={() => { close(); look({ size: v }); }}><span style={{ fontSize: v ?? "14px" }}>{name}</span></MenuItem>)}
      </Pop>
      <Gap />
      <Tool label="Bold (Ctrl+B)" active={s.bold} on={() => run().toggleBold().run()}><b className="text-[0.95rem]">B</b></Tool>
      <Tool label="Italic (Ctrl+I)" active={s.italic} on={() => run().toggleItalic().run()}><i className="font-serif text-base font-semibold">I</i></Tool>
      <Tool label="Underline (Ctrl+U)" active={s.underline} on={() => run().toggleUnderline().run()}><u className="text-[0.95rem] font-medium">U</u></Tool>
      <Pop label="Text and background colour" keepFocus panel="w-56 p-3" className={cx(tool, "flex! items-center gap-0.5")}
        trigger={<><span aria-hidden className="border-b-[3px] text-[0.95rem] font-semibold leading-[1.05]" style={{ borderColor: s.look.color ?? "currentColor" }}>A</span><Down /></>}>
        {(close) => (["color", "background"] as const).map((k) => (
          <div key={k} className="mb-2 last:mb-0">
            <MenuHead>{k === "color" ? "Text colour" : "Background colour"}</MenuHead>
            <div className="grid grid-cols-10 gap-1">
              {COLORS.map((c) => <button key={c} type="button" aria-label={`${k === "color" ? "Text" : "Background"} ${c}`} onClick={() => { close(); look({ [k]: c }); }} className={cx("size-[1.05rem] rounded border border-slate-400 hover:scale-125", s.look[k] === c && "ring-2 ring-brand-500")} style={{ background: c }} />)}
            </div>
            <button type="button" onClick={() => { close(); look({ [k]: null }); }} className="mt-1.5 rounded px-1 text-xs font-medium text-brand-700 hover:underline">None</button>
          </div>
        ))}
      </Pop>
      <Gap />
      <Pop label="Align" keepFocus className={cx(tool, "flex! items-center gap-0.5")} trigger={<><Icon name={s.align === "center" ? "alignCenter" : s.align === "right" ? "alignRight" : "alignLeft"} size={17} /><Down /></>}>
        {(close) => ([["Left", "alignLeft", null], ["Centre", "alignCenter", "center"], ["Right", "alignRight", "right"]] as const).map(([name, icon, v]) => (
          <MenuItem key={name} icon={icon} active={s.align === (v ?? "left")} onClick={() => { close(); align(v); }}>{name}</MenuItem>
        ))}
      </Pop>
      <Tool label="Numbered list" icon="numbers" active={s.ol} on={() => run().toggleOrderedList().run()} />
      <Tool label="Bulleted list" icon="bullets" active={s.ul} on={() => run().toggleBulletList().run()} />
      <Tool label="Indent less" icon="outdent" on={() => indent(editor, -1)} />
      <Tool label="Indent more" icon="indent" on={() => indent(editor, 1)} />
      <Tool label="Quote" icon="quote" active={s.quote} on={() => run().toggleBlockquote().run()} />
      <Gap />
      <Tool label="Strikethrough" active={s.strike} on={() => run().toggleStrike().run()}><s className="text-[0.95rem] font-medium">S</s></Tool>
      <Tool label="Remove formatting" icon="clearFormat" on={() => run().unsetAllMarks().clearNodes().updateAttributes("paragraph", { align: null, indent: 0 }).run()} />
    </div>
  );
}

/** The words of a link and where it goes. */
export function LinkForm({ editor, close }: { editor: Editor; close: () => void }) {
  const { from, to } = editor.state.selection;
  const had = (editor.getAttributes("link").href as string | undefined) ?? "";
  const [text, setText] = useState(() => editor.state.doc.textBetween(from, to, " "));
  const [url, setUrl] = useState(had);
  const field = "mt-1 h-9 w-full rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-2.5 text-sm font-normal text-slate-900";
  function apply() {
    const u = url.trim();
    if (!u) return;
    const href = /^(https?:|mailto:|tel:)/i.test(u) ? u : /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(u) ? `mailto:${u}` : `https://${u.replace(/^\/+/, "")}`;
    close();
    const c = editor.chain().focus();
    if (had && from === to) c.extendMarkRange("link").setLink({ href }).run();
    else if (text.trim() && text !== editor.state.doc.textBetween(from, to, " ")) c.insertContent({ type: "text", text: text.trim(), marks: [{ type: "link", attrs: { href } }] }).run();
    else if (from === to) c.insertContent({ type: "text", text: u, marks: [{ type: "link", attrs: { href } }] }).run();
    else c.setLink({ href }).run();
  }
  return (
    <form className="w-72 space-y-2.5 p-1.5" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); apply(); }}>
      <label className="block text-xs font-semibold text-slate-500">Text<input value={text} onChange={(e) => setText(e.target.value)} className={field} /></label>
      <label className="block text-xs font-semibold text-slate-500">Link<input data-autofocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="site.com/page" inputMode="url" autoComplete="off" className={field} /></label>
      <div className="flex gap-2">
        <button type="submit" disabled={!url.trim()} className={cx(buttonClass("primary", "sm"), "flex-1")}>{had ? "Change link" : "Add link"}</button>
        {had && <button type="button" onClick={() => { close(); editor.chain().focus().extendMarkRange("link").unsetLink().run(); }} className={buttonClass("secondary", "sm")}>Remove</button>}
      </div>
    </form>
  );
}

const EMOJI: [string, string][] = [
  ["Smileys", "😀 😃 😄 😁 😊 🙂 😉 😍 🤩 😎 🤔 😅 😂 🙃 😇 🥳 😴 😐 😕 🙁 😢 😭 😤 😱 😬 🤯"], ["Hands", "👍 👎 👌 🙏 👏 🙌 🤝 👋 ✌️ 🤞 💪 👉 👈 👆 👇 ✍️"],
  ["Work", "📧 📩 📎 📌 📍 📅 ⏰ ⏳ 📞 💼 💻 📱 🖨️ 📈 📉 📊 📝 📄 📚 🔍 🔗 🔒 🔑 💡 🛠️ ⚙️ 💰 💳 🧾 🏆 🎯 🚀"], ["Signs", "✅ ☑️ ✔️ ❌ ⚠️ ❗ ❓ ⭐ 🌟 ✨ 🔥 💯 🎉 🎁 ❤️ 💙 💚 💛 🟢 🟡 🔴 🔵"], ["Other", "🌞 🌧️ 🌍 🌱 🌸 ☕ 🍕 🍰 🏠 🏢 🏪 🚗 ✈️ 🎂 🎄 🪔 ⚽ 🎵"],
];
export const EmojiGrid = ({ onPick }: { onPick: (e: string) => void }) => (
  <div className="w-[17.5rem]">
    {EMOJI.map(([name, all]) => (
      <div key={name}>
        <MenuHead>{name}</MenuHead>
        <div className="grid grid-cols-8 gap-0.5">{all.split(" ").map((e) => <button key={e} type="button" onClick={() => onPick(e)} className="grid size-8 place-items-center rounded-md text-lg hover:bg-slate-200 focus-visible:bg-slate-200">{e}</button>)}</div>
      </div>
    ))}
  </div>
);
