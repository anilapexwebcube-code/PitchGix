// Shared by the AI review response generator's page, API routes and tests (no server code here).

export const TONES = {
  professional: { label: "Professional", hint: "Polite, calm and clear." },
  friendly: { label: "Friendly", hint: "Warm and relaxed, like a local business owner." },
  apologetic: { label: "Apologetic", hint: "Owns the problem without admitting fault." },
  grateful: { label: "Grateful", hint: "Puts the thank-you first." },
  short: { label: "Short", hint: "One or two sentences." },
} as const;
export type Tone = keyof typeof TONES;
export const TONE_KEYS = Object.keys(TONES) as Tone[];
export const isTone = (value: unknown): value is Tone => typeof value === "string" && value in TONES;

export const SENTIMENTS = {
  positive: { label: "Positive", tone: "green" },
  mixed: { label: "Mixed", tone: "amber" },
  neutral: { label: "Neutral", tone: "gray" },
  negative: { label: "Negative", tone: "red" },
} as const;
export type Sentiment = keyof typeof SENTIMENTS;
export const SENTIMENT_KEYS = Object.keys(SENTIMENTS) as Sentiment[];

/** Topics that make a quick public reply risky: a manager should read these before anything is posted. */
export const RISK_FLAGS = {
  injury_or_safety: "Injury or safety concern",
  money_demand: "Refund or compensation demand",
  legal_threat: "Legal action mentioned",
  regulator: "Regulator or authority mentioned",
  named_staff: "Names a member of staff",
  discrimination: "Discrimination claim",
  health_or_hygiene: "Health or hygiene complaint",
  personal_details: "Contains personal details",
  wrong_business: "May be about another business",
  abusive: "Abusive language",
} as const;
export type RiskFlag = keyof typeof RISK_FLAGS;
export const RISK_FLAG_KEYS = Object.keys(RISK_FLAGS) as RiskFlag[];

/** Google rejects owner replies over 4,096 characters; Google's own guidance is to keep them short. */
export const GOOGLE_REPLY_LIMIT = 4_096;
export const REVIEW_TEXT_LIMIT = 5_000;
export const BUSINESS_DETAILS_LIMIT = 600;

export type ReviewAnalysis = {
  sentiment: Sentiment;
  /** How the review reads, e.g. "frustrated", "delighted". */
  feelings: string[];
  summary: string;
  positives: string[];
  complaints: string[];
  riskFlags: RiskFlag[];
  /** What to do before replying when a risk flag is set; empty otherwise. */
  riskAdvice: string;
};

export type ReviewResponse = { analysis: ReviewAnalysis; reply: string };

/** A review fetched from Google, with the attribution Google requires us to show. */
export type FetchedReview = {
  id: string;
  author: string;
  authorUrl: string;
  rating: number | null;
  text: string;
  language: string;
  relativeTime: string;
  publishTime: string;
  googleMapsUrl: string;
  /** the owner's public reply, when the review was read with the extension and is already answered */
  ownerReply?: string;
};

export type ReviewedPlace = {
  placeId: string;
  name: string;
  address: string;
  category: string;
  rating: number | null;
  reviewCount: number | null;
  mapsUrl: string;
  status: "open" | "temporarily_closed" | "permanently_closed" | "unknown";
};

// Each pattern is a plain-language signal; the AI also looks for these, this is the safety net.
const RISK_PATTERNS: [RiskFlag, RegExp][] = [
  ["injury_or_safety", /\b(injur\w*|hurt (?:my|me|him|her|them|their|his|our)|bleed\w*|hospital\w*|emergency room|ambulance|(?:fell|tripped|slipped) (?:over|down|on|off)|burn(?:ed|t) (?:my|me|him|her)|unsafe|dangerous|hazard\w*|gas leak|electrocut\w*|allergic reaction|anaphyla\w*)\b/i],
  ["money_demand", /\b(refund\w*|money back|compensat\w*|reimburs\w*|charge ?back|pay me back|owe me)\b/i],
  ["legal_threat", /\b(lawyer|attorney|solicitor|sue|suing|lawsuit|legal action|(?:see|take) (?:you|them|this) (?:to|in) court|small claims|litigat\w*)\b/i],
  ["regulator", /\b(trading standards|better business bureau|bbb|ombudsman|consumer (?:forum|court|protection)|health (?:department|inspector)|police|regulator|licensing board|ftc|cqc|ofsted)\b/i],
  ["discrimination", /\b(racis[mt]\w*|sexis[mt]\w*|homophob\w*|transphob\w*|discriminat\w*)\b/i],
  ["health_or_hygiene", /\b(food poisoning|poisoned|vomit\w*|threw up|sick after|diarrh\w*|cockroach\w*|rats|mice|bed ?bugs?|mou?ldy?|hair in (?:my|the)|filthy|unhygienic|undercooked)\b/i],
  ["abusive", /\b(f+u+c+k\w*|sh[i1]t+y?|bastards?|bitch\w*|idiots?|scum\w*)\b/i],
];

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /(?:\+?\d[\s().-]?){9,}\d/;

/** Risk flags found by simple word matching, merged with the AI's own so an obvious one is never missed. */
export function riskFlagsFromText(text: string): RiskFlag[] {
  const flags = RISK_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([flag]) => flag);
  if (EMAIL.test(text) || PHONE.test(text)) flags.push("personal_details");
  return flags;
}

export function mergeRiskFlags(...lists: readonly (readonly string[])[]): RiskFlag[] {
  const found = new Set(lists.flat());
  return RISK_FLAG_KEYS.filter((flag) => found.has(flag));
}

export type ReplyCheck = { level: "warning" | "info"; message: string };

const OFFER = /\b(refund\w*|money back|reimburs\w*|compensat\w*|discount\w*|voucher\w*|coupon\w*|gift card|free of charge|on the house|% off|credit (?:to|on) your account)\b/i;
const NEGATED_OFFER = /\b(?:not|no|never|cannot|can['’]t|don['’]t|won['’]t|unable to)\b[^.!?]{0,40}$/i;
const PLACEHOLDER = /\[[^\]\n]{1,40}\]|\{\{[^}\n]{1,40}\}\}|<[A-Z][A-Z _-]{1,30}>/;
const ASKS_TO_CHANGE = /\b(?:remove|delete|edit|update|change|amend|take down|revise)\b[^.!?]{0,40}\b(?:review|rating|stars?|feedback)\b/i;
const INCENTIVE = /\b(?:in exchange for|in return for|for (?:a|your) (?:5|five)[- ]star)\b/i;

/**
 * Checks a drafted or edited reply before it is posted: the things that get a business in trouble
 * (offers in writing, asking for a changed review, private details) and the things Google won't accept.
 */
export function checkReply(reply: string, reviewAuthor = ""): ReplyCheck[] {
  const checks: ReplyCheck[] = [];
  const text = reply.trim();
  if (!text) return [{ level: "warning", message: "The reply is empty." }];
  if (text.length > GOOGLE_REPLY_LIMIT) {
    checks.push({ level: "warning", message: `Google accepts replies up to ${GOOGLE_REPLY_LIMIT.toLocaleString("en-US")} characters. Shorten it by ${(text.length - GOOGLE_REPLY_LIMIT).toLocaleString("en-US")}.` });
  }
  const offer = text.match(OFFER);
  if (offer && !NEGATED_OFFER.test(text.slice(0, offer.index))) {
    checks.push({ level: "warning", message: `It mentions “${offer[0]}”. An offer in a public reply is a written promise. Make it privately if you mean to.` });
  }
  if (ASKS_TO_CHANGE.test(text) || INCENTIVE.test(text)) {
    checks.push({ level: "warning", message: "It asks the customer to change or remove their review, which Google's policies don't allow." });
  }
  if (PLACEHOLDER.test(text)) {
    checks.push({ level: "warning", message: "It still has a placeholder in brackets. Replace it before posting." });
  }
  if (EMAIL.test(text) || PHONE.test(text)) {
    checks.push({ level: "info", message: "It includes an email address or phone number. Make sure it's the business's, not the customer's." });
  }
  const surname = reviewAuthor.trim().split(/\s+/).slice(1).find((part) => part.replace(/\W/g, "").length > 1);
  if (surname && new RegExp(`\\b${surname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) {
    checks.push({ level: "info", message: "It uses the reviewer's full name. A first name is friendlier and more private." });
  }
  if (text.length > 900) {
    checks.push({ level: "info", message: "It's long. Google shows only the first few lines, so most people won't read past them." });
  }
  return checks;
}

export const starsLabel = (rating: number | null) => (rating == null ? "No star rating" : `${rating} star${rating === 1 ? "" : "s"}`);
