-- The Credits page of Link Building: what kind each transaction is and whose it is, and the credits users ask for.
-- Every step can run again on a database that already has it.
CREATE TABLE IF NOT EXISTS "link_credit_asks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"price" numeric(12, 2),
	"currency" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_credit_asks_amount_ck" CHECK ("link_credit_asks"."amount" > 0),
	CONSTRAINT "link_credit_asks_status_ck" CHECK ("link_credit_asks"."status" in ('pending', 'approved', 'declined', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "link_credits" ADD COLUMN IF NOT EXISTS "kind" text;--> statement-breakpoint
ALTER TABLE "link_credits" ADD COLUMN IF NOT EXISTS "owner_id" uuid;--> statement-breakpoint
-- transactions from before: a deleted campaign left no id, so those are told apart by the text the app wrote
UPDATE "link_credits" SET "kind" = CASE
	WHEN "campaign_id" IS NOT NULL OR "note" LIKE 'Start of "%' OR "note" LIKE 'More links in "%' OR "note" LIKE 'Fewer links in "%' OR "note" LIKE 'Links not posted in "%' THEN CASE WHEN "amount" < 0 THEN 'usage' ELSE 'refund' END
	WHEN "amount" < 0 THEN 'removal' ELSE 'topup' END
WHERE "kind" IS NULL;--> statement-breakpoint
UPDATE "link_credits" x SET "owner_id" = c."owner_id" FROM "link_campaigns" c WHERE c."id" = x."campaign_id" AND x."owner_id" IS NULL;--> statement-breakpoint
ALTER TABLE "link_credits" ALTER COLUMN "kind" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "link_credit_asks" DROP CONSTRAINT IF EXISTS "link_credit_asks_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "link_credit_asks" ADD CONSTRAINT "link_credit_asks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_credit_asks" DROP CONSTRAINT IF EXISTS "link_credit_asks_decided_by_users_id_fk";--> statement-breakpoint
ALTER TABLE "link_credit_asks" ADD CONSTRAINT "link_credit_asks_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_credit_asks_user_idx" ON "link_credit_asks" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_credit_asks_status_idx" ON "link_credit_asks" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "link_credits" DROP CONSTRAINT IF EXISTS "link_credits_owner_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "link_credits" ADD CONSTRAINT "link_credits_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_credits_owner_idx" ON "link_credits" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "link_credits" DROP CONSTRAINT IF EXISTS "link_credits_kind_ck";--> statement-breakpoint
ALTER TABLE "link_credits" ADD CONSTRAINT "link_credits_kind_ck" CHECK ("link_credits"."kind" in ('topup', 'auto', 'removal', 'usage', 'refund'));--> statement-breakpoint
-- Row Level Security for the new table, the same lock as every other table (see 0002)
ALTER TABLE public."link_credit_asks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE who text;
BEGIN
  FOREACH who IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = who) THEN
      EXECUTE format('REVOKE ALL ON public.link_credit_asks FROM %I', who);
    END IF;
  END LOOP;
END $$;
