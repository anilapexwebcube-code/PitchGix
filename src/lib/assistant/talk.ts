// Small talk that needs no AI: greetings, thanks, and what the assistant can do for this person. It answers at once, and differently each time.
import { KINDS, type Run, type StepKind } from "./types";
import type { ToolKey } from "../tools";

type Who = { name: string; tools: readonly ToolKey[] };
type Talk = "able" | "who" | "how" | "thanks" | "bye" | "hello" | "fine";
const END = "(?: (?:there|assistant|pitchgix|buddy|friend|team|dear|again|so much|a lot|very much|for (?:that|this|your help|the help)|mate|man|sir|to you|today|doing|now))*";
const KNOWN: [Talk, RegExp][] = [
  ["able", new RegExp(`^(?:so )?(?:what (?:all )?(?:can|do|could) you (?:do|help (?:me )?with)(?: for me)?|how can you help(?: me)?|help(?: me)?|what are you(?: good)? for|what is this)${END}$`)],
  ["who", new RegExp(`^(?:who|what) are you${END}$|^what(?:'s| is) your name$|^are you (?:a |an )?(?:robot|bot|human|person|ai|real)${END}$`)],
  ["how", new RegExp(`^how(?:'s| is) (?:it going|everything|your day)${END}$|^how are (?:you|things)${END}$|^how do you do$|^what'?s up$|^sup$|^kaise ho$`)],
  ["thanks", new RegExp(`^(?:many |ok |okay )?(?:thanks|thank you|thankyou|thx|ty|cheers|much appreciated|dhanyavaad|shukriya)${END}$`)],
  ["bye", new RegExp(`^(?:ok |okay )?(?:bye|goodbye|bye bye|see you|see ya|good night|talk later|that'?s all|that is all|i'?m done)(?: later| tomorrow| soon| for now)?${END}$`)],
  ["hello", new RegExp(`^(?:hi+|hello+|hey+|hiya|yo|namaste|namaskar|good (?:morning|afternoon|evening|day)|greetings)${END}$`)],
  ["fine", /^(?:ok(?:ay)?|cool|great|nice|perfect|awesome|good|got it|i see|alright|all right|understood|sounds good|wow|i'?m (?:good|fine|ok|well)|fine|lovely|amazing|good job|well done|great work)$/],
];
/** What kind of small talk a message is; null as soon as it says anything more. "Hi, how are you?" counts as the second part. */
export function talkOf(text: string): Talk | null {
  const parts = text.toLowerCase().replace(/’/g, "'").replace(/\p{Extended_Pictographic}|\uFE0F/gu, " ").split(/[.,!?;:\n]+/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const found = parts.map((p) => KNOWN.find(([, r]) => r.test(p))?.[0] ?? null);
  return found.includes(null) ? null : KNOWN.map(([k]) => k).find((k) => found.includes(k)) ?? null;
}

const CAN: [StepKind, string][] = [
  ["scan", "see where a business ranks on Google Maps, once or on a schedule"], ["deep", "run a full audit of a Google Business Profile"], ["crawl", "check a website for problems"], ["suspension", "check a listing for the risk of being suspended"],
  ["posts", "draft Google posts"], ["replies", "draft replies to reviews"], ["reply", "answer a review you paste here"], ["reviewlink", "make a link for collecting reviews"], ["links", "plan a link campaign"], ["tags", "write titles and descriptions for a web page"], ["email", "write an email"],
];
/** Only what this person's team has. */
export function ableText(u: Who): string {
  const can = CAN.filter(([k]) => u.tools.includes(KINDS[k].tool)).map(([, x]) => `• ${x[0].toUpperCase()}${x.slice(1)}`);
  return `I'm your PitchGix assistant. You can talk to me the way you would to a colleague. I can:\n\n${can.join("\n")}\n\nI can also explain how anything in PitchGix works, and look up your own numbers. Nothing that uses credits starts until you say yes.`;
}
export const firstName = (name: string) => { const x = name.trim().split(/\s+/)[0] ?? ""; return /^[\p{L}'’-]{2,20}$/u.test(x) ? x : ""; };

/** The answer to small talk, or null when the message is about something. `{name}` is filled in when it is shown. */
export function smallTalk(text: string, u: Who, turns: Run[]): string | null {
  const kind = talkOf(text), n = turns.length, one = (...xs: string[]) => xs[n % xs.length];
  const busy = turns.at(-1)?.status === "running";
  switch (kind) {
    case "able": return ableText(u);
    case "who": return "I'm the PitchGix assistant, an AI helper, not a person. I know how PitchGix works, and I can do many of its jobs for you. What are you working on?";
    case "how": return one("I'm doing well, thank you for asking! How about you? Tell me what you're working on and I'll help.", "All good here, thanks! What can I take off your plate today?");
    case "thanks": return one("You're welcome, {name}! Is there anything else I can help with?", "Happy to help! Just tell me when you need something else.", "Any time! I'm here if you need anything more.");
    case "bye": return "Bye for now, {name}! This conversation is saved, so we can pick it up whenever you like.";
    case "hello": return n ? "Hello again, {name}! What would you like to do next?" : one("Hi {name}! Good to see you. What can I help you with today?");
    case "fine": return busy ? "I'm still working on it. You'll see the result here as soon as it's ready." : one("Great! What would you like to do next?", "Good! Just tell me what's next.");
    default: return null;
  }
}
/** Puts the person's first name in, or takes its place out neatly. */
export const withName = (say: string, name: string) => { const x = firstName(name); return x ? say.replaceAll("{name}", x) : say.replace(/,? ?\{name\}/g, ""); };
