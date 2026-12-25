CREATE TABLE "rank_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"tracker_id" uuid,
	"keyword_id" uuid,
	"schedule_id" uuid,
	"scan_id" uuid,
	"about" text NOT NULL,
	"keyword" text NOT NULL,
	"rule" text NOT NULL,
	"up" boolean,
	"text" text NOT NULL,
	"from_value" numeric(6, 2),
	"to_value" numeric(6, 2),
	"page" text DEFAULT '' NOT NULL,
	"day" date NOT NULL,
	"read_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rank_days" (
	"keyword_id" uuid NOT NULL,
	"day" date NOT NULL,
	"position" numeric(6, 2) NOT NULL,
	"clicks" integer NOT NULL,
	"impressions" integer NOT NULL,
	"pages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "rank_days_keyword_id_day_pk" PRIMARY KEY("keyword_id","day")
);
--> statement-breakpoint
CREATE TABLE "rank_keywords" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tracker_id" uuid NOT NULL,
	"keyword" text NOT NULL,
	"target_url" text DEFAULT '' NOT NULL,
	"handled_day" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rank_map_rules" (
	"schedule_id" uuid PRIMARY KEY NOT NULL,
	"rules" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rank_trackers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"link_id" uuid,
	"property" text NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"device" text DEFAULT '' NOT NULL,
	"rules" jsonb NOT NULL,
	"threshold" integer DEFAULT 5 NOT NULL,
	"channels" jsonb NOT NULL,
	"slack_enc" text,
	"latest_day" date,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_at" timestamp with time zone,
	"told_at" timestamp with time zone,
	"error" text DEFAULT '' NOT NULL,
	"send_error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rank_alerts" ADD CONSTRAINT "rank_alerts_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_alerts" ADD CONSTRAINT "rank_alerts_tracker_id_rank_trackers_id_fk" FOREIGN KEY ("tracker_id") REFERENCES "public"."rank_trackers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_alerts" ADD CONSTRAINT "rank_alerts_keyword_id_rank_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."rank_keywords"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_alerts" ADD CONSTRAINT "rank_alerts_schedule_id_grid_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."grid_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_alerts" ADD CONSTRAINT "rank_alerts_scan_id_grid_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."grid_scans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_days" ADD CONSTRAINT "rank_days_keyword_id_rank_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."rank_keywords"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_keywords" ADD CONSTRAINT "rank_keywords_tracker_id_rank_trackers_id_fk" FOREIGN KEY ("tracker_id") REFERENCES "public"."rank_trackers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_map_rules" ADD CONSTRAINT "rank_map_rules_schedule_id_grid_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."grid_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD CONSTRAINT "rank_trackers_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_trackers" ADD CONSTRAINT "rank_trackers_link_id_google_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."google_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rank_alerts_owner_idx" ON "rank_alerts" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "rank_alerts_tracker_idx" ON "rank_alerts" USING btree ("tracker_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rank_alerts_keyword_uq" ON "rank_alerts" USING btree ("keyword_id","rule","day");--> statement-breakpoint
CREATE UNIQUE INDEX "rank_alerts_scan_uq" ON "rank_alerts" USING btree ("scan_id","keyword","rule");--> statement-breakpoint
CREATE UNIQUE INDEX "rank_keywords_tracker_uq" ON "rank_keywords" USING btree ("tracker_id","keyword");--> statement-breakpoint
CREATE INDEX "rank_trackers_owner_idx" ON "rank_trackers" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "rank_trackers_next_idx" ON "rank_trackers" USING btree ("next_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rank_trackers_owner_site_uq" ON "rank_trackers" USING btree ("owner_id","property","country","device");--> statement-breakpoint
-- Row Level Security for the new tables, the same lock as every other table (see 0002 and 0026)
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['rank_alerts', 'rank_days', 'rank_keywords', 'rank_map_rules', 'rank_trackers'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', tbl);
    END IF;
  END LOOP;
END $$;
