CREATE TABLE "rank_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tracker_id" uuid NOT NULL,
	"day" date NOT NULL,
	"text" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rank_prefs" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"email" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rank_reads" (
	"tracker_id" uuid NOT NULL,
	"days" integer NOT NULL,
	"key" text NOT NULL,
	"data" jsonb NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rank_reads_tracker_id_days_pk" PRIMARY KEY("tracker_id","days")
);
--> statement-breakpoint
CREATE TABLE "rank_slack" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"hook_enc" text NOT NULL,
	"trackers" jsonb,
	"rules" jsonb NOT NULL,
	"maps" boolean DEFAULT true NOT NULL,
	"weekly" boolean DEFAULT true NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"fails" integer DEFAULT 0 NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "rank_trackers_owner_site_uq";--> statement-breakpoint
ALTER TABLE "rank_keywords" ADD COLUMN "tags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "rank_keywords" ADD COLUMN "line" jsonb;--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD COLUMN "tags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD COLUMN "client_id" uuid;--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD COLUMN "brand_words" jsonb;--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD COLUMN "area_words" jsonb;--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD COLUMN "weekly_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "rank_notes" ADD CONSTRAINT "rank_notes_tracker_id_rank_trackers_id_fk" FOREIGN KEY ("tracker_id") REFERENCES "public"."rank_trackers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_notes" ADD CONSTRAINT "rank_notes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_prefs" ADD CONSTRAINT "rank_prefs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_reads" ADD CONSTRAINT "rank_reads_tracker_id_rank_trackers_id_fk" FOREIGN KEY ("tracker_id") REFERENCES "public"."rank_trackers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_slack" ADD CONSTRAINT "rank_slack_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rank_notes_tracker_idx" ON "rank_notes" USING btree ("tracker_id","day");--> statement-breakpoint
CREATE INDEX "rank_slack_owner_idx" ON "rank_slack" USING btree ("owner_id","created_at");--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD CONSTRAINT "rank_trackers_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rank_trackers_owner_name_uq" ON "rank_trackers" USING btree ("owner_id","property","country","device","name");--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD CONSTRAINT "rank_trackers_share_token_unique" UNIQUE("share_token");--> statement-breakpoint
-- A webhook saved for one website becomes a channel for that website
INSERT INTO "rank_slack" ("owner_id", "name", "hook_enc", "trackers", "rules", "maps")
SELECT "owner_id", left(regexp_replace("property", '^(sc-domain:|https?://)', ''), 40), "slack_enc", jsonb_build_array("id"),
  (SELECT coalesce(jsonb_agg(r.key), '[]'::jsonb) FROM jsonb_each_text("rules") r WHERE r.value = 'true'), false
FROM "rank_trackers" WHERE "slack_enc" IS NOT NULL AND "channels"->>'slack' = 'true';--> statement-breakpoint
UPDATE "rank_trackers" SET "channels" = "channels" - 'slack';--> statement-breakpoint
ALTER TABLE "rank_trackers" DROP COLUMN "slack_enc";--> statement-breakpoint
-- Row Level Security for the new tables, the same lock as every other table (see 0002 and 0026)
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['rank_notes', 'rank_prefs', 'rank_reads', 'rank_slack'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', tbl);
    END IF;
  END LOOP;
END $$;
