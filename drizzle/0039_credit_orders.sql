-- The Credits page: audit and grid credits next to link building credits, and what is paid for them with Stripe.
-- Every step can run again on a database that already has it.
CREATE TABLE IF NOT EXISTS "credit_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"unit" text NOT NULL,
	"amount" integer NOT NULL,
	"bonus" integer DEFAULT 0 NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"currency" text NOT NULL,
	"promo" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'created' NOT NULL,
	"stripe_session" text,
	"stripe_payment" text,
	"error" text DEFAULT '' NOT NULL,
	"checked_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_orders_stripe_session_unique" UNIQUE("stripe_session"),
	CONSTRAINT "credit_orders_stripe_payment_unique" UNIQUE("stripe_payment"),
	CONSTRAINT "credit_orders_kind_ck" CHECK ("credit_orders"."kind" in ('buy', 'auto', 'card')),
	CONSTRAINT "credit_orders_unit_ck" CHECK ("credit_orders"."unit" in ('link', 'audit', 'grid')),
	CONSTRAINT "credit_orders_status_ck" CHECK ("credit_orders"."status" in ('created', 'charging', 'paid', 'failed', 'expired')),
	CONSTRAINT "credit_orders_amount_ck" CHECK ("credit_orders"."amount" >= 0 and "credit_orders"."bonus" >= 0 and "credit_orders"."price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "link_credits" DROP CONSTRAINT IF EXISTS "link_credits_kind_ck";--> statement-breakpoint
ALTER TABLE "link_credit_asks" ADD COLUMN IF NOT EXISTS "unit" text DEFAULT 'link' NOT NULL;--> statement-breakpoint
ALTER TABLE "link_credits" ADD COLUMN IF NOT EXISTS "unit" text DEFAULT 'link' NOT NULL;--> statement-breakpoint
ALTER TABLE "link_credits" ADD COLUMN IF NOT EXISTS "ref" uuid;--> statement-breakpoint
ALTER TABLE "credit_orders" DROP CONSTRAINT IF EXISTS "credit_orders_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "credit_orders" ADD CONSTRAINT "credit_orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "credit_orders_status_idx" ON "credit_orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "credit_orders_user_idx" ON "credit_orders" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "credit_orders_auto_uq" ON "credit_orders" USING btree ("kind") WHERE "credit_orders"."kind" = 'auto' and "credit_orders"."status" in ('created', 'charging');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_credits_ref_idx" ON "link_credits" USING btree ("ref");--> statement-breakpoint
ALTER TABLE "link_credit_asks" DROP CONSTRAINT IF EXISTS "link_credit_asks_unit_ck";--> statement-breakpoint
ALTER TABLE "link_credit_asks" ADD CONSTRAINT "link_credit_asks_unit_ck" CHECK ("link_credit_asks"."unit" in ('link', 'audit', 'grid'));--> statement-breakpoint
ALTER TABLE "link_credits" DROP CONSTRAINT IF EXISTS "link_credits_unit_ck";--> statement-breakpoint
ALTER TABLE "link_credits" ADD CONSTRAINT "link_credits_unit_ck" CHECK ("link_credits"."unit" in ('link', 'audit', 'grid'));--> statement-breakpoint
ALTER TABLE "link_credits" ADD CONSTRAINT "link_credits_kind_ck" CHECK ("link_credits"."kind" in ('topup', 'purchase', 'bonus', 'auto', 'removal', 'usage', 'refund'));--> statement-breakpoint
-- Row Level Security for the new table, the same lock as every other table (see 0002)
ALTER TABLE public."credit_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE who text;
BEGIN
  FOREACH who IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = who) THEN
      EXECUTE format('REVOKE ALL ON public.credit_orders FROM %I', who);
    END IF;
  END LOOP;
END $$;
