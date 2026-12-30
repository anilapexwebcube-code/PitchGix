-- Credits belong to one user, not to a team: what someone buys is theirs alone.
ALTER TABLE "credit_accounts" ADD COLUMN IF NOT EXISTS "user_id" uuid;--> statement-breakpoint
ALTER TABLE "credit_accounts" DROP CONSTRAINT IF EXISTS "credit_accounts_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "credit_accounts" ADD CONSTRAINT "credit_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_accounts" DROP CONSTRAINT IF EXISTS "credit_accounts_user_id_unique";--> statement-breakpoint
ALTER TABLE "credit_accounts" ADD CONSTRAINT "credit_accounts_user_id_unique" UNIQUE("user_id");--> statement-breakpoint
DO $$
DECLARE
	house uuid := '00000000-0000-4000-8000-000000000001';
	payer uuid;
	package_moves boolean := false;
BEGIN
	IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'credit_accounts' AND column_name = 'team_id') THEN RETURN; END IF;

	-- the account of a team goes to who pays for it, or who bought last, or its first member: with it the package, the card, and the credits that were for nobody in particular
	UPDATE "credit_accounts" "c" SET "user_id" = "w"."who" FROM (
		SELECT DISTINCT ON ("who") "id", "who" FROM (
			SELECT "x"."id", "x"."package" IS NOT NULL AS "has", coalesce("x"."payer_id",
				(SELECT "o"."user_id" FROM "credit_orders" "o" WHERE "o"."account_id" = "x"."id" AND "o"."status" = 'paid' AND "o"."user_id" IS NOT NULL ORDER BY "o"."paid_at" DESC NULLS LAST LIMIT 1),
				(SELECT "u"."id" FROM "users" "u" WHERE "u"."team_id" = "x"."team_id" ORDER BY "u"."active" DESC, "u"."created_at" LIMIT 1)) AS "who"
			FROM "credit_accounts" "x" WHERE "x"."id" <> house
		) "y" WHERE "who" IS NOT NULL ORDER BY "who", "has" DESC
	) "w" WHERE "w"."id" = "c"."id";

	-- everyone else who bought, asked for or used credits gets an account
	SELECT "payer_id" INTO payer FROM "credit_accounts" WHERE "id" = house;
	INSERT INTO "credit_accounts" ("user_id", "auto")
	SELECT "who", '{"on": false, "below": 10, "add": 100, "promo": ""}'::jsonb FROM (
		SELECT "owner_id" AS "who" FROM "link_credits" WHERE "account_id" <> house OR "kind" = 'purchase'
		UNION SELECT "user_id" FROM "credit_orders" UNION SELECT "user_id" FROM "link_credit_asks" UNION SELECT payer
	) "x" WHERE "who" IS NOT NULL ON CONFLICT ("user_id") DO NOTHING;

	-- the package and the card that an admin saved for the workspace are that admin's
	UPDATE "credit_accounts" "c" SET "package" = "h"."package", "next" = "h"."next", "renews" = "h"."renews", "paid_until" = "h"."paid_until", "auto" = "h"."auto", "customer" = "h"."customer", "card" = "h"."card",
		"anchor" = CASE WHEN "h"."package" IS NULL THEN "c"."anchor" ELSE "h"."anchor" END,
		"period_start" = CASE WHEN "h"."package" IS NULL THEN "c"."period_start" ELSE "h"."period_start" END,
		"period_end" = CASE WHEN "h"."package" IS NULL THEN "c"."period_end" ELSE "h"."period_end" END
		FROM "credit_accounts" "h" WHERE "h"."id" = house AND "c"."user_id" = payer AND "c"."package" IS NULL AND "c"."card" IS NULL;
	IF FOUND THEN
		SELECT "package" IS NOT NULL INTO package_moves FROM "credit_accounts" WHERE "id" = house;
		UPDATE "link_credits" SET "account_id" = (SELECT "id" FROM "credit_accounts" WHERE "user_id" = payer)
			WHERE "account_id" = house AND "owner_id" IS NULL AND ("kind" = 'auto' OR (package_moves AND "pool" = 'month'));
		UPDATE "credit_orders" SET "account_id" = (SELECT "id" FROM "credit_accounts" WHERE "user_id" = payer) WHERE "account_id" = house AND "user_id" IS NULL;
		UPDATE "credit_accounts" SET "package" = NULL, "next" = NULL, "renews" = false, "paid_until" = NULL, "customer" = NULL, "card" = NULL,
			"period_end" = CASE WHEN package_moves THEN now() ELSE "period_end" END WHERE "id" = house;
	END IF;

	-- who used more than they brought in used the credits of others: that stays paid by the account it came from
	WITH "short" AS (
		SELECT "l"."account_id", "l"."owner_id", "l"."unit", "l"."pool", -sum("l"."amount") AS "n" FROM "link_credits" "l" JOIN "credit_accounts" "c" ON "c"."user_id" = "l"."owner_id" AND "c"."id" <> "l"."account_id"
		WHERE "l"."account_id" <> house OR EXISTS (SELECT 1 FROM "link_credits" "b" WHERE "b"."account_id" = house AND "b"."owner_id" = "l"."owner_id" AND "b"."kind" = 'purchase')
		GROUP BY 1, 2, 3, 4 HAVING sum("l"."amount") < 0
	)
	INSERT INTO "link_credits" ("account_id", "unit", "pool", "kind", "amount", "note", "owner_id")
	SELECT "account_id", "unit", "pool", 'topup', "n", 'Was paid from shared credits', "owner_id" FROM "short"
	UNION ALL SELECT "account_id", "unit", "pool", 'removal', -"n", 'Used by others while the credits were shared', NULL FROM "short";
	-- everything someone bought, was given or used moves to their own account; from the workspace only of those who bought there
	UPDATE "link_credits" "l" SET "account_id" = "c"."id" FROM "credit_accounts" "c" WHERE "c"."user_id" = "l"."owner_id" AND "c"."id" <> "l"."account_id"
		AND ("l"."account_id" <> house OR EXISTS (SELECT 1 FROM "link_credits" "b" WHERE "b"."account_id" = house AND "b"."owner_id" = "l"."owner_id" AND "b"."kind" = 'purchase'));
	UPDATE "credit_orders" "o" SET "account_id" = "c"."id" FROM "credit_accounts" "c" WHERE "c"."user_id" = "o"."user_id" AND "c"."id" <> "o"."account_id";
	UPDATE "link_credit_asks" "a" SET "account_id" = "c"."id" FROM "credit_accounts" "c" WHERE "c"."user_id" = "a"."user_id" AND "c"."id" <> "a"."account_id";
	-- no balance is below zero, also where others had used credits of someone who now has them back
	INSERT INTO "link_credits" ("account_id", "unit", "pool", "kind", "amount", "note")
	SELECT "account_id", "unit", "pool", 'topup', -sum("amount"), 'Evened out when each user got their own credits' FROM "link_credits" GROUP BY 1, 2, 3 HAVING sum("amount") < 0;
	-- a balance may be lower now: no card is charged for that until its user switches the automatic top-up on again
	UPDATE "credit_accounts" SET "auto" = "auto" || '{"on": false}'::jsonb;
	UPDATE "credit_orders" SET "status" = 'expired' WHERE "kind" = 'auto' AND "status" = 'created';
END $$;--> statement-breakpoint
ALTER TABLE "credit_accounts" DROP COLUMN IF EXISTS "team_id";--> statement-breakpoint
ALTER TABLE "credit_accounts" DROP COLUMN IF EXISTS "payer_id";
