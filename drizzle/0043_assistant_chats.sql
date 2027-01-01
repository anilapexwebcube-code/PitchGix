ALTER TABLE "assistant_runs" DROP CONSTRAINT "assistant_runs_status_ck";--> statement-breakpoint
ALTER TABLE "assistant_runs" ADD COLUMN "chat_id" uuid;--> statement-breakpoint
-- each request from before becomes a conversation of its own
UPDATE "assistant_runs" SET "chat_id" = "id";--> statement-breakpoint
ALTER TABLE "assistant_runs" ALTER COLUMN "chat_id" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "assistant_runs_chat_idx" ON "assistant_runs" USING btree ("chat_id","created_at");--> statement-breakpoint
ALTER TABLE "assistant_runs" ADD CONSTRAINT "assistant_runs_status_ck" CHECK ("assistant_runs"."status" in ('planned', 'answered', 'running', 'done', 'partly', 'failed', 'stopped', 'replaced'));
