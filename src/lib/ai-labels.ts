// Labels for the AI reading of a reply; client-safe.
import type { ReplyIntent, ReplyPriority } from "@/db/schema";

export const INTENT_LABEL: Record<ReplyIntent, string> = {
  price_request: "Asks for price",
  negotiation: "Negotiating",
  site_metrics: "Asks DA / traffic",
  content_question: "Content / topics",
  sample_request: "Wants samples",
  ready_to_publish: "Ready to go ahead",
  payment: "Payment",
  not_interested: "Not interested",
  other: "Other",
};
export const PRIORITY_LABEL: Record<ReplyPriority, string> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };
export const PRIORITY_TONE: Record<ReplyPriority, "red" | "amber" | "blue" | "gray"> = { urgent: "red", high: "amber", normal: "blue", low: "gray" };
export const PRIORITIES = Object.keys(PRIORITY_LABEL) as ReplyPriority[];
