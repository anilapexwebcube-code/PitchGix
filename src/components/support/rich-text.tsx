// A ticket's description: a small document (paragraphs, lists, bold, italic, links), kept as data and never as HTML.
// It is drawn here with React elements, so nothing a customer pastes can run in the page of the admin who reads it.
import { Fragment, type ReactNode } from "react";
import type { JSONContent } from "@tiptap/react";

export type RichDoc = JSONContent;

/** The look of the text, the same while writing it and while reading it. */
export const RICH_TEXT = "whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 [&_:is(p,ul,ol)+:is(p,ul,ol)]:mt-2 [&_li+li]:mt-1 [&_li>:is(ul,ol)]:!mt-1 [&_ul]:list-disc [&_ol]:list-decimal [&_:is(ul,ol)]:pl-6 [&_strong]:font-semibold [&_a]:font-medium [&_a]:text-brand-700 [&_a]:underline [&_a]:underline-offset-2";

const SAFE = /^(https?:\/\/|mailto:|tel:)/i;
/** What was typed as a link address, made complete ("example.com" gets https://). null = not an address that can be opened. */
export function linkAddress(typed: string): string | null {
  const s = typed.trim();
  const full = SAFE.test(s) ? s : /^[^\s/@]+@[^\s/@]+$/.test(s) ? `mailto:${s}` : `https://${s}`;
  if (/\s/.test(full) || !URL.canParse(full)) return null;
  const { protocol, hostname } = new URL(full);
  return !protocol.startsWith("http") || hostname.includes(".") || hostname === "localhost" ? full : null;
}

/** A document of one plain paragraph. */
export const plain = (text: string): RichDoc => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

/** Only the words, for the search and to see if anything was written. */
export const wordsOf = (n: RichDoc): string => n.text ?? (n.type === "hardBreak" ? "\n" : (n.content ?? []).map(wordsOf).join(n.type === "paragraph" ? "" : "\n"));

/** Without the empty lines before and after the text. */
export function trimmed(doc: RichDoc): RichDoc {
  const all = doc.content ?? [], written = all.map((n) => !!wordsOf(n).trim());
  return { ...doc, content: all.slice(Math.max(0, written.indexOf(true)), written.lastIndexOf(true) + 1) };
}

function draw(n: RichDoc): ReactNode {
  const inside = n.content?.map((x, i) => <Fragment key={i}>{draw(x)}</Fragment>);
  switch (n.type) {
    case "text": return (n.marks ?? []).reduce<ReactNode>((el, m) => {
      const href = String(m.attrs?.href ?? "");
      return m.type === "bold" ? <strong>{el}</strong> : m.type === "italic" ? <em>{el}</em>
        : m.type === "link" && SAFE.test(href) ? <a href={href} target="_blank" rel="noopener noreferrer nofollow">{el}</a> : el;
    }, n.text);
    case "hardBreak": return <br />;
    case "paragraph": return <p>{inside ?? <br />}</p>;
    case "bulletList": return <ul>{inside}</ul>;
    case "orderedList": return <ol start={Number(n.attrs?.start) || 1}>{inside}</ol>;
    case "listItem": return <li>{inside}</li>;
    default: return inside;
  }
}

export const RichText = ({ doc }: { doc: RichDoc }) => <>{draw(doc)}</>;
