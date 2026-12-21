export type ExtractedPage = {
  title: string;
  description: string;
  h1: string;
  bodyText: string;
  wordCount: number;
  metadata: {
    titleCount: number;
    descriptionCount: number;
    canonicalCount: number;
    openGraphTitleCount: number;
    openGraphDescriptionCount: number;
  };
};

export class PageAnalysisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PageAnalysisError";
  }
}

function decodeEntities(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (entity, code: string) => {
    const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
    if (!code.startsWith("#")) return named[code.toLowerCase()] ?? entity;
    const point = code[1]?.toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
    return Number.isInteger(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

function textFromHtml(value: string) {
  return decodeEntities(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function attribute(tag: string, name: string) {
  const match = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return decodeEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
}

export function extractPage(html: string): ExtractedPage {
  const titleTags = [...html.matchAll(/<title\b[^>]*>/gi)];
  const title = textFromHtml(html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] ?? "").slice(0, 300);
  const metaTags = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag);
  const descriptionTags = metaTags.filter((tag) => attribute(tag, "name").toLowerCase() === "description");
  const description = descriptionTags[0] ? attribute(descriptionTags[0], "content").slice(0, 1_000) : "";
  const canonicalTags = [...html.matchAll(/<link\b[^>]*>/gi)]
    .map(([tag]) => tag)
    .filter((tag) => attribute(tag, "rel").toLowerCase().split(/\s+/).includes("canonical"));
  const openGraphTitleTags = metaTags.filter((tag) => attribute(tag, "property").toLowerCase() === "og:title");
  const openGraphDescriptionTags = metaTags.filter((tag) => attribute(tag, "property").toLowerCase() === "og:description");
  const h1 = textFromHtml(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1] ?? "").slice(0, 300);
  const article = html.match(/<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)\s*>/i)?.[1] ?? html;
  const fullBodyText = textFromHtml(article
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(script|style|noscript|svg|iframe)\b[^>]*\/?>/gi, " "));
  if (fullBodyText.length < 40) throw new PageAnalysisError("This page doesn't contain enough readable text to generate useful tags.");
  return {
    title,
    description,
    h1,
    bodyText: fullBodyText.slice(0, 10_000),
    wordCount: fullBodyText.split(/\s+/).filter(Boolean).length,
    metadata: {
      titleCount: titleTags.length,
      descriptionCount: descriptionTags.length,
      canonicalCount: canonicalTags.length,
      openGraphTitleCount: openGraphTitleTags.length,
      openGraphDescriptionCount: openGraphDescriptionTags.length,
    },
  };
}
