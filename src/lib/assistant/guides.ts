// What the assistant knows about PitchGix: the help guides of the app itself. It finds the ones a message is about, for AI to answer from,
// and answers simple questions from them when there is no AI.
import { GUIDES, accessText, plain, type Guide } from "../help";
import type { ToolKey } from "../tools";

const WORDS: [what: RegExp, answer: string, guide?: string][] = [
  [/\bnap\b/, "NAP stands for name, address and phone number. They should be written the same way on the website, the Google listing and every directory."],
  [/\bcitations?\b/, "A citation is a place on the web that lists a business with its name, address and phone number, such as a directory. The same details everywhere help Google trust the business."],
  [/\bbacklinks?\b/, "A backlink is a link from another website to yours. Links from real, related sites help a website and its map listing rank higher."],
  [/\b(niche|guest) (blog )?(links?|posts?)\b/, "A niche blog link is a link from a blog about the same subject as the business, inside a useful article."],
  [/\banchor texts?\b|\blink texts?\b/, "Anchor text is the words people click in a link. A natural mix of the business name, plain words and a few search terms is safest."],
  [/\b(map|grid) (rank )?scans?\b|\bgrid rank\b/, "A map scan searches Google Maps from many points around a business and shows its place at each one, because results differ from street to street.", "map-rank-scan"],
  [/\bgrid credits?\b/, "One grid credit is one search at one point. A 7 × 7 grid for one search term uses up to 49.", "map-rank-scan"],
  [/\b(local|map) pack\b|\btop 3\b/, "The local pack is the map with three businesses that Google shows above the normal results. Being in those three brings most of the calls."],
  [/\bsuspen/, "Google can take a listing off the map when it breaks its rules, for example with extra words in the name or an address where nobody can visit. The suspension check looks for those risks.", "suspension-check"],
  [/\bdeep (gbp )?audit\b/, "A deep audit checks the whole Google Business Profile: its details, reviews, website and map rank, and lists what to fix first.", "deep-audit"],
  [/\bmeta (tags?|titles?|descriptions?)\b/, "Meta tags are the title and the short description of a page that Google shows in its results.", "meta-tags"],
  [/\bcrawl\b|\bsite audit\b/, "A crawl reads a website page by page, like a search engine does, and lists broken links, missing titles and other problems.", "site-audit"],
  [/\b(gbp|gmb|google business profile)\b/, "A Google Business Profile is the free listing of a business on Google Search and Maps, with its hours, reviews, photos and posts."],
];
/** Advice people often want. General knowledge about local search, so it holds for any business. */
const ADVICE: [RegExp, string, string?][] = [
  [/\b(build|get|buy|make|plan)\b.{0,20}\b(back)?links?\b(?!.*\breviews?\b)|\blink (building|campaigns?)\b/, "You plan links as a campaign, under **Link campaigns**: set up the business, choose how many citations and blog links each month gets, then review it and submit it for approval. Tell me the business and the number of months, and I'll draft one for you."],
  [/\b(improve|increase|boost|raise|better|higher|grow|fix)\b.{0,40}\b(rank\w*|position|visibility|seo)\b|\brank (better|higher)\b/, "These move a business up on Google Maps the most:\n\n1. Choose the most exact main category in the Google profile.\n2. Collect new reviews steadily, and answer every one.\n3. Keep the name, address and phone number the same everywhere.\n4. Have a page on the website for each main service and place.\n5. Earn links and citations from local and related sites.\n\nA map scan first shows where it is weak, and a later one shows what changed.", "map-rank-scan"],
  [/\b(near|far|farther|further|distance|away|close|nearby|another area|other side)\b.{0,80}\b(map|maps|rank\w*|show\w*|appear\w*)\b|\b(map|maps|rank\w*|show\w*|appear\w*)\b.{0,80}\b(near|far|farther|further|distance|away|nearby)\b/, "Distance is one of the three things Google Maps looks at, next to how well the business fits the search and how well known it is. So it is normal to show up close to the shop and drop out further away, where other businesses are nearer. More reviews, the right category, and local links and citations widen the area. A map scan shows point by point where it starts to fall off, which is a good picture to show a client.", "map-rank-scan"],
  [/\b(bad|negative|angry|1[ -]star|one[ -]star|2[ -]star|fake)\b.{0,20}\breviews?\b/, "Answer within a day or two, calmly and by name. Thank them, say sorry for what went wrong without arguing, and offer to sort it out by phone or email. Other customers read the answer more than the review. If it is fake or breaks Google's rules, report it on Google too. Paste the review here and I'll write a reply for you.", "ai-review-replies"],
];
const SKIP = new Set("a an the is are was do does did can could should would i we you my our your it its this that to of for in on at with and or from by how what why when where who which me us be if there have has got get make use please about tell explain show want need pitchgix way work works thing one any some into not no so then just also more mean forgot forget turn".split(" "));
const stem = (w: string) => w.replace(/(ies)$/, "y").replace(/(ing|es|s)$/, "").replace(/e$/, "");
const wordsOf = (s: string) => [...new Set(s.toLowerCase().replace(/['’]/g, "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !SKIP.has(w)).map(stem))];
const QUESTION = /^(what|how|why|when|where|who|which|can|could|do|does|is|are|should|explain|tell me|meaning of)\b|\?\s*$/i;
export const isQuestion = (text: string) => QUESTION.test(text.trim());

// ---------- finding guides ----------

/** Where a word stands in a guide decides how much it counts. */
type Entry = { g: Guide; words: Map<string, number> };
let entries: Entry[] | null = null, rare = new Map<string, number>();
function index(): Entry[] {
  if (entries) return entries;
  const made = GUIDES.map((g) => {
    const words = new Map<string, number>(), put = (text: string, n: number) => { for (const w of wordsOf(text)) words.set(w, Math.max(words.get(w) ?? 0, n)); };
    put(g.title, 4); put(g.keywords.join(" "), 3); put(g.faq.map((f) => f.q).join(" "), 2); put(`${g.summary} ${g.open.label} ${g.steps.map((x) => x.title).join(" ")}`, 2);
    put([...g.steps.map((x) => x.text), ...g.tips, ...g.need, ...g.faq.map((f) => f.a)].join(" "), 1);
    return { g, words };
  });
  const seen = new Map<string, number>();
  for (const e of made) for (const w of e.words.keys()) seen.set(w, (seen.get(w) ?? 0) + 1);
  rare = new Map([...seen].map(([w, n]) => [w, Math.log(1 + made.length / n)]));
  return (entries = made);
}
/** The guides a text is about, the best first. `before`: what was said just before it, which counts less. */
export function findGuides(text: string, before = "", most = 3): Guide[] {
  const list = index(), now = wordsOf(text), old = wordsOf(before).filter((w) => !now.includes(w));
  const sum = (e: Entry, words: string[]) => words.reduce((n, w) => n + (e.words.get(w) ?? 0) * (rare.get(w) ?? 0), 0);
  const all = list.map((e) => ({ g: e.g, n: sum(e, now) + sum(e, old) * 0.35 })).sort((a, b) => b.n - a.n), best = all[0]?.n ?? 0;
  return best < 3 ? [] : all.filter((x) => x.n >= best * 0.45).slice(0, most).map((x) => x.g);
}
/** Guides worth offering when nothing could be answered: at least two words of the text are what they are about. */
export const closeGuides = (text: string): Guide[] => { const words = wordsOf(text); return findGuides(text, "", 4).filter((g) => words.filter((w) => (index().find((e) => e.g === g)!.words.get(w) ?? 0) >= 3).length >= 2).slice(0, 2); };
/** A whole guide as text, for AI to answer from. */
export const guideText = (g: Guide): string => plain([
  `${g.title}. ${g.summary}`, `Page: ${g.open.label} (${g.open.href}). For: ${accessText(g)}.`, g.need.length ? `Have ready: ${g.need.join(" ")}` : "",
  ...g.steps.map((x, i) => `Step ${i + 1}, ${x.title}: ${x.text}`), ...g.tips.map((x) => `Tip: ${x}`), ...g.faq.map((f) => `Q: ${f.q} A: ${f.a}`),
].filter(Boolean).join("\n")).slice(0, 6000);
/** Every guide in a line, so AI can ask for one that was not found by its words, for example in another language. */
export const GUIDE_LIST = GUIDES.map((g) => `- ${g.slug}: ${g.title}. ${plain(g.summary)}`).join("\n");
export const guidesBy = (slugs: string[]): Guide[] => [...new Set(slugs)].flatMap((s) => GUIDES.find((g) => g.slug === s) ?? []);
/** Can this user open what the guide is about? */
export const mayUse = (g: Guide, u: { role: string; tools: readonly ToolKey[] }): boolean => {
  const a = g.access;
  return a === "admin" ? u.role === "admin" : typeof a === "string" || ("tool" in a ? u.tools.includes(a.tool) : a.any.some((k) => u.tools.includes(k)));
};

// ---------- answers without AI ----------

/** `slug`: the guide to read, or "". Null when nothing fits well. `page`: the page the text names, whose own guide comes first. */
export function helpFor(text: string, page = ""): { text: string; slug: string } | null {
  const s = text.trim().toLowerCase().replace(/’/g, "'");
  if (s.length > 400) return null;
  // "I forgot my password" asks for help too, but then every word has to fit
  const least = QUESTION.test(s) ? 0.6 : 1;
  const advice = /^(how|why|what|can|should|tell me|explain)\b|\b(what (do|should|can)|how (do|can|to)|why)\b/.test(s) && ADVICE.find(([r]) => r.test(s)), word = /^(what('s| is| are| does)|explain|tell me|meaning of|why|how (does|do) (a|an|the)? ?\w+ ?\w* work)\b/.test(s) && WORDS.find(([r]) => r.test(s)), found = advice || word;
  if (found) return { text: found[1], slug: found[2] ?? "" };
  const asked = wordsOf(s);
  if (!asked.length) return null;
  const share = (x: string) => { const has = wordsOf(x); return asked.filter((w) => has.includes(w)).length / asked.length; };
  // "how do I …" wants the steps, not one answer from the questions at the end
  const how = least === 1 || /\bhow (do|can|should|to)\b|\bset ?up\b/.test(s);
  let best = { n: 0, text: "", slug: "" };
  // the best guide first, so it wins when two fit equally well
  const own = page && GUIDES.find((g) => g.open.href === page), list = findGuides(text, "", 6);
  for (const [i, g] of (own ? [own, ...list.filter((g) => g !== own)] : list).entries()) {
    for (const f of g.faq) { const q = share(f.q), its = wordsOf(f.q), back = its.filter((w) => asked.includes(w)).length / Math.max(1, its.length), n = q + share(f.a) / 10 + back * 0.2 - i * 0.12; if (q >= least && back >= 0.4 && n > best.n) best = { n, text: f.a, slug: g.slug }; }
    const fits = share(`${g.title} ${g.keywords.join(" ")}`), n = fits + (how ? 0.15 : 0) - i * 0.12;
    if (fits >= least && n > best.n) best = { n, text: how ? `${g.summary}\n\n${g.steps.slice(0, 7).map((x, i) => `${i + 1}. ${x.title}`).join("\n")}` : `**${g.title}**: ${g.summary}`, slug: g.slug };
  }
  return best.n ? { text: best.text, slug: best.slug } : null;
}
