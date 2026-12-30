-- Every team gets its own credits: balances, monthly package, saved card, payments and requests. Everything that is there
-- now belongs to the workspace's own account, where an admin can move it from. Every step can run again on a database that already has it.
CREATE TABLE IF NOT EXISTS "credit_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid,
	"payer_id" uuid,
	"package" jsonb,
	"next" jsonb,
	"renews" boolean DEFAULT false NOT NULL,
	"paid_until" timestamp with time zone,
	"anchor" timestamp with time zone DEFAULT now() NOT NULL,
	"period_start" timestamp with time zone DEFAULT now() NOT NULL,
	"period_end" timestamp with time zone DEFAULT now() NOT NULL,
	"auto" jsonb NOT NULL,
	"customer" text,
	"card" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_accounts_team_id_unique" UNIQUE("team_id")
);
--> statement-breakpoint
ALTER TABLE "credit_accounts" DROP CONSTRAINT IF EXISTS "credit_accounts_team_id_teams_id_fk";--> statement-breakpoint
ALTER TABLE "credit_accounts" ADD CONSTRAINT "credit_accounts_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_accounts" DROP CONSTRAINT IF EXISTS "credit_accounts_payer_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "credit_accounts" ADD CONSTRAINT "credit_accounts_payer_id_users_id_fk" FOREIGN KEY ("payer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "credit_accounts_paid_idx" ON "credit_accounts" USING btree ("paid_until");--> statement-breakpoint
ALTER TABLE "link_credits" ADD COLUMN IF NOT EXISTS "account_id" uuid;--> statement-breakpoint
ALTER TABLE "link_credits" ADD COLUMN IF NOT EXISTS "pool" text DEFAULT 'pack' NOT NULL;--> statement-breakpoint
ALTER TABLE "link_credits" DROP CONSTRAINT IF EXISTS "link_credits_kind_ck";--> statement-breakpoint
ALTER TABLE "link_credits" ADD CONSTRAINT "link_credits_kind_ck" CHECK ("link_credits"."kind" in ('topup', 'purchase', 'bonus', 'auto', 'removal', 'usage', 'refund', 'monthly', 'expired', 'reversal'));--> statement-breakpoint
ALTER TABLE "link_credits" DROP CONSTRAINT IF EXISTS "link_credits_pool_ck";--> statement-breakpoint
ALTER TABLE "link_credits" ADD CONSTRAINT "link_credits_pool_ck" CHECK ("link_credits"."pool" in ('month', 'pack'));--> statement-breakpoint
-- the workspace's own account, with the card and the paid automatic top-up that were saved for everyone (one purchase must get it above its line), and what is left of this month's grid credits
WITH "house" AS (
	INSERT INTO "credit_accounts" ("id", "anchor", "period_start", "period_end", "auto", "customer", "card")
	SELECT '00000000-0000-4000-8000-000000000001', "m"."from", "m"."from", "m"."from" + interval '1 month',
		jsonb_build_object('on', coalesce(("a"."auto"->>'on')::boolean AND ("a"."auto"->>'charge')::boolean, false), 'below', least(coalesce(("a"."auto"->>'below')::int, 10), coalesce(("a"."auto"->>'add')::int, 100), 500), 'add', coalesce(("a"."auto"->>'add')::int, 100), 'promo', coalesce("a"."auto"->>'promo', '')),
		"c"."value"->>'customer', CASE WHEN "c"."value" IS NOT NULL THEN "c"."value" - 'customer' END
	FROM (SELECT date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS "from") "m"
	LEFT JOIN (SELECT "value"->'linkCreditPlan'->'auto' AS "auto" FROM "settings" WHERE "key" = 'workspace') "a" ON true
	LEFT JOIN (SELECT "value" FROM "settings" WHERE "key" = 'credits:card') "c" ON true
	ON CONFLICT ("id") DO NOTHING
	RETURNING "id", "period_start"
), "grid" AS (
	SELECT "house"."id", coalesce((SELECT ("value"->>'gridMonthlyCredits')::int FROM "settings" WHERE "key" = 'workspace'), 5000)
		- coalesce((SELECT "used" FROM "grid_usage" WHERE "month" = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM')), 0)
		- coalesce((SELECT sum("amount") FROM "link_credits" WHERE "unit" = 'grid' AND "kind" = 'usage' AND "created_at" >= "house"."period_start"), 0) AS "left"
	FROM "house"
)
INSERT INTO "link_credits" ("account_id", "unit", "pool", "kind", "amount", "note")
SELECT "id", 'grid', 'month', 'monthly', "left", 'Grid credits left of this month' FROM "grid" WHERE "left" > 0;--> statement-breakpoint
-- the saved card belongs to who saved it last
UPDATE "credit_accounts" SET "payer_id" = (SELECT "user_id" FROM "credit_orders" WHERE "kind" = 'card' AND "status" = 'paid' AND "user_id" IS NOT NULL ORDER BY "paid_at" DESC NULLS LAST LIMIT 1)
	WHERE "id" = '00000000-0000-4000-8000-000000000001' AND "card" IS NOT NULL AND "payer_id" IS NULL;--> statement-breakpoint
DELETE FROM "settings" WHERE "key" = 'credits:card';--> statement-breakpoint
UPDATE "link_credits" SET "account_id" = '00000000-0000-4000-8000-000000000001' WHERE "account_id" IS NULL;--> statement-breakpoint
ALTER TABLE "link_credits" ALTER COLUMN "account_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "link_credits" DROP CONSTRAINT IF EXISTS "link_credits_account_id_credit_accounts_id_fk";--> statement-breakpoint
ALTER TABLE "link_credits" ADD CONSTRAINT "link_credits_account_id_credit_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."credit_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_credits_account_idx" ON "link_credits" USING btree ("account_id","unit","id");--> statement-breakpoint
ALTER TABLE "credit_orders" ADD COLUMN IF NOT EXISTS "account_id" uuid;--> statement-breakpoint
ALTER TABLE "credit_orders" ADD COLUMN IF NOT EXISTS "detail" jsonb;--> statement-breakpoint
ALTER TABLE "credit_orders" ADD COLUMN IF NOT EXISTS "refunded" numeric(12, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "credit_orders" ADD COLUMN IF NOT EXISTS "receipt" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- a payment page that is still open pays for the team of who opened it
INSERT INTO "credit_accounts" ("team_id", "auto")
SELECT DISTINCT "u"."team_id", '{"on": false, "below": 10, "add": 100, "promo": ""}'::jsonb FROM "credit_orders" "o" JOIN "users" "u" ON "u"."id" = "o"."user_id" WHERE "u"."team_id" IS NOT NULL AND "o"."account_id" IS NULL AND "o"."status" = 'created'
ON CONFLICT ("team_id") DO NOTHING;--> statement-breakpoint
UPDATE "credit_orders" "o" SET "account_id" = "c"."id" FROM "users" "u" JOIN "credit_accounts" "c" ON "c"."team_id" = "u"."team_id" WHERE "u"."id" = "o"."user_id" AND "o"."account_id" IS NULL AND "o"."status" = 'created';--> statement-breakpoint
UPDATE "credit_orders" SET "account_id" = '00000000-0000-4000-8000-000000000001' WHERE "account_id" IS NULL;--> statement-breakpoint
ALTER TABLE "credit_orders" ALTER COLUMN "account_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "credit_orders" DROP CONSTRAINT IF EXISTS "credit_orders_account_id_credit_accounts_id_fk";--> statement-breakpoint
ALTER TABLE "credit_orders" ADD CONSTRAINT "credit_orders_account_id_credit_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."credit_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_orders" DROP CONSTRAINT IF EXISTS "credit_orders_kind_ck";--> statement-breakpoint
ALTER TABLE "credit_orders" ADD CONSTRAINT "credit_orders_kind_ck" CHECK ("credit_orders"."kind" in ('buy', 'auto', 'card', 'package', 'renew'));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "credit_orders_account_idx" ON "credit_orders" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "credit_orders_charge_uq" ON "credit_orders" USING btree ("account_id","kind") WHERE "credit_orders"."kind" in ('auto', 'renew') and "credit_orders"."status" in ('created', 'charging');--> statement-breakpoint
DROP INDEX IF EXISTS "credit_orders_auto_uq";--> statement-breakpoint
ALTER TABLE "link_credit_asks" ADD COLUMN IF NOT EXISTS "account_id" uuid;--> statement-breakpoint
-- a request that still waits goes to the team of who asked
INSERT INTO "credit_accounts" ("team_id", "auto")
SELECT DISTINCT "u"."team_id", '{"on": false, "below": 10, "add": 100, "promo": ""}'::jsonb FROM "link_credit_asks" "a" JOIN "users" "u" ON "u"."id" = "a"."user_id" WHERE "u"."team_id" IS NOT NULL AND "a"."account_id" IS NULL
ON CONFLICT ("team_id") DO NOTHING;--> statement-breakpoint
UPDATE "link_credit_asks" "a" SET "account_id" = coalesce((SELECT "c"."id" FROM "users" "u" JOIN "credit_accounts" "c" ON "c"."team_id" = "u"."team_id" WHERE "u"."id" = "a"."user_id"), '00000000-0000-4000-8000-000000000001') WHERE "a"."account_id" IS NULL;--> statement-breakpoint
ALTER TABLE "link_credit_asks" ALTER COLUMN "account_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "link_credit_asks" DROP CONSTRAINT IF EXISTS "link_credit_asks_account_id_credit_accounts_id_fk";--> statement-breakpoint
ALTER TABLE "link_credit_asks" ADD CONSTRAINT "link_credit_asks_account_id_credit_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."credit_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- campaigns that already started used all their credits then: their links are never charged again
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'link_campaigns' AND column_name = 'prepaid') THEN
    ALTER TABLE "link_campaigns" ADD COLUMN "prepaid" boolean DEFAULT false NOT NULL;
    UPDATE "link_campaigns" SET "prepaid" = true WHERE "status" IN ('active', 'paused', 'completed');
    -- one credit is one published link; costs that an admin chose stay
    UPDATE "settings" SET "value" = jsonb_set(jsonb_set("value", '{linkRates,niche,credits}', '1'), '{linkRates,city,credits}', '1')
      WHERE "key" = 'workspace' AND "value"->'linkRates'->'citation'->>'credits' = '1' AND "value"->'linkRates'->'niche'->>'credits' = '5' AND "value"->'linkRates'->'city'->>'credits' = '8';
  END IF;
END $$;--> statement-breakpoint
-- Row Level Security for the new table, the same lock as every other table (see 0002)
ALTER TABLE public."credit_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE who text;
BEGIN
  FOREACH who IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = who) THEN
      EXECUTE format('REVOKE ALL ON public.credit_accounts FROM %I', who);
    END IF;
  END LOOP;
END $$;
