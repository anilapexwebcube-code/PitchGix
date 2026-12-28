-- Puts "user_name" and "user_email" right after "user_id". PostgreSQL cannot move a column, so the ones that belong after
-- them are made again behind them, with everything that is in them. The table, its numbers and its files stay the same.
ALTER TABLE "support_tickets" RENAME COLUMN "subject" TO "old_subject";--> statement-breakpoint
ALTER TABLE "support_tickets" RENAME COLUMN "body" TO "old_body";--> statement-breakpoint
ALTER TABLE "support_tickets" RENAME COLUMN "status" TO "old_status";--> statement-breakpoint
ALTER TABLE "support_tickets" RENAME COLUMN "priority" TO "old_priority";--> statement-breakpoint
ALTER TABLE "support_tickets" RENAME COLUMN "issue" TO "old_issue";--> statement-breakpoint
ALTER TABLE "support_tickets" RENAME COLUMN "created_at" TO "old_created_at";--> statement-breakpoint
ALTER TABLE "support_tickets" RENAME COLUMN "updated_at" TO "old_updated_at";--> statement-breakpoint
ALTER TABLE "support_tickets"
	ADD COLUMN "subject" text,
	ADD COLUMN "body" jsonb,
	ADD COLUMN "status" text DEFAULT 'open',
	ADD COLUMN "priority" text DEFAULT 'medium',
	ADD COLUMN "issue" text,
	ADD COLUMN "created_at" timestamp with time zone DEFAULT now(),
	ADD COLUMN "updated_at" timestamp with time zone DEFAULT now();--> statement-breakpoint
UPDATE "support_tickets" SET "subject" = "old_subject", "body" = "old_body", "status" = "old_status", "priority" = "old_priority",
	"issue" = "old_issue", "created_at" = "old_created_at", "updated_at" = "old_updated_at";--> statement-breakpoint
-- Stops here, and undoes everything, if a single value was not copied.
DO $$ BEGIN
	IF EXISTS (SELECT 1 FROM "support_tickets" WHERE ("subject", "body", "status", "priority", "issue", "created_at", "updated_at")
		IS DISTINCT FROM ("old_subject", "old_body", "old_status", "old_priority", "old_issue", "old_created_at", "old_updated_at")) THEN
		RAISE EXCEPTION 'support_tickets: a value was not copied';
	END IF;
END $$;--> statement-breakpoint
-- The checks and indexes of the old columns go with them and are made again below.
ALTER TABLE "support_tickets"
	DROP COLUMN "old_subject",
	DROP COLUMN "old_body",
	DROP COLUMN "old_status",
	DROP COLUMN "old_priority",
	DROP COLUMN "old_issue",
	DROP COLUMN "old_created_at",
	DROP COLUMN "old_updated_at";--> statement-breakpoint
ALTER TABLE "support_tickets"
	ALTER COLUMN "subject" SET NOT NULL,
	ALTER COLUMN "body" SET NOT NULL,
	ALTER COLUMN "status" SET NOT NULL,
	ALTER COLUMN "priority" SET NOT NULL,
	ALTER COLUMN "issue" SET NOT NULL,
	ALTER COLUMN "created_at" SET NOT NULL,
	ALTER COLUMN "updated_at" SET NOT NULL,
	ADD CONSTRAINT "support_tickets_status_ck" CHECK ("support_tickets"."status" in ('open', 'in_progress', 'resolved', 'closed')),
	ADD CONSTRAINT "support_tickets_priority_ck" CHECK ("support_tickets"."priority" in ('low', 'medium', 'high', 'urgent')),
	ADD CONSTRAINT "support_tickets_issue_ck" CHECK ("support_tickets"."issue" in ('campaigns', 'delivery', 'mailboxes', 'contacts', 'inbox', 'gmb', 'links', 'reports', 'account', 'feature', 'other'));--> statement-breakpoint
CREATE INDEX "support_tickets_user_idx" ON "support_tickets" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "support_tickets_created_idx" ON "support_tickets" USING btree ("created_at");
