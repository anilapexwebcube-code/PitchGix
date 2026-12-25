-- Creates the Link Building, Google Business Profile and Site audit tables where a database missed them (migrations run by date,
-- so one that ran another branch first can pass an older migration by). Does nothing on a database that has them.
CREATE TABLE IF NOT EXISTS "link_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"module_id" uuid,
	"source" text DEFAULT 'plan' NOT NULL,
	"month" integer,
	"kind" text NOT NULL,
	"due_on" date NOT NULL,
	"target_url" text NOT NULL,
	"anchor_type" text,
	"anchor_text" text,
	"status" text DEFAULT 'planned' NOT NULL,
	"posted_url" text,
	"posted_at" timestamp with time zone,
	"posted_by" uuid,
	"title" text DEFAULT '' NOT NULL,
	"image_id" uuid,
	"health" text,
	"page_check" jsonb,
	"checked_at" timestamp with time zone,
	"lost_at" timestamp with time zone,
	"proof_id" uuid,
	CONSTRAINT "link_activities_status_ck" CHECK ("link_activities"."status" in ('planned', 'posted') and ("link_activities"."status" = 'posted') = ("link_activities"."posted_at" is not null)),
	CONSTRAINT "link_activities_kind_ck" CHECK ("link_activities"."kind" in ('citation', 'niche', 'city')),
	CONSTRAINT "link_activities_lost_ck" CHECK ("link_activities"."lost_at" is null or "link_activities"."status" = 'posted'),
	CONSTRAINT "link_activities_source_ck" CHECK ("link_activities"."source" = 'manual' or ("link_activities"."source" = 'plan' and "link_activities"."month" is not null)),
	CONSTRAINT "link_activities_health_ck" CHECK ("link_activities"."health" in ('ok', 'warning', 'broken'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_anchors" (
	"target_id" uuid NOT NULL,
	"type" text NOT NULL,
	"percent" integer NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "link_anchors_target_id_type_pk" PRIMARY KEY("target_id","type"),
	CONSTRAINT "link_anchors_type_ck" CHECK ("link_anchors"."type" in ('primary', 'generic', 'branded', 'partial')),
	CONSTRAINT "link_anchors_percent_ck" CHECK ("link_anchors"."percent" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "link_campaigns_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"custom_name" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"owner_id" uuid,
	"business_name" text DEFAULT '' NOT NULL,
	"website" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"business" jsonb NOT NULL,
	"city_asked" text,
	"city_requested" boolean DEFAULT false NOT NULL,
	"duration_months" integer DEFAULT 1 NOT NULL,
	"links" integer DEFAULT 0 NOT NULL,
	"credits" integer DEFAULT 0 NOT NULL,
	"rates" jsonb,
	"start_date" date,
	"submitted_at" timestamp with time zone,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"reject_reason" text DEFAULT '' NOT NULL,
	"launched_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_campaigns_status_ck" CHECK ("link_campaigns"."status" in ('draft', 'submitted', 'review', 'approved', 'rejected', 'active', 'paused', 'completed')),
	CONSTRAINT "link_campaigns_numbers_ck" CHECK ("link_campaigns"."duration_months" between 1 and 12 and "link_campaigns"."links" >= 0 and "link_campaigns"."credits" >= 0),
	CONSTRAINT "link_campaigns_launched_ck" CHECK ("link_campaigns"."status" in ('draft', 'submitted', 'review', 'approved', 'rejected') or ("link_campaigns"."launched_at" is not null and "link_campaigns"."start_date" is not null and "link_campaigns"."rates" is not null))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_credits" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"amount" integer NOT NULL,
	"note" text NOT NULL,
	"campaign_id" uuid,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_history" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"campaign_id" uuid NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"alt" text DEFAULT '' NOT NULL,
	"width" integer,
	"height" integer,
	"sha256" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_media_kind_ck" CHECK ("link_media"."kind" in ('logo', 'gallery', 'link', 'proof'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_modules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"month_id" uuid NOT NULL,
	"target_id" uuid,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"quantity" integer NOT NULL,
	"delay_days" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "link_modules_kind_ck" CHECK ("link_modules"."kind" in ('citation', 'niche', 'city')),
	CONSTRAINT "link_modules_numbers_ck" CHECK ("link_modules"."quantity" > 0 and "link_modules"."delay_days" between 0 and 29),
	CONSTRAINT "link_modules_target_ck" CHECK (("link_modules"."kind" = 'citation') = ("link_modules"."target_id" is null))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_months" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"drip_days" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "link_months_numbers_ck" CHECK ("link_months"."position" between 1 and 12 and "link_months"."drip_days" between 0 and 30)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"name" text NOT NULL,
	"rows" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"month_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"url" text,
	"keywords_typed" boolean DEFAULT false NOT NULL,
	"keyword_round" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_activities_campaign_id_link_campaigns_id_fk' AND conrelid = 'public.link_activities'::regclass) THEN
		ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_activities_module_id_link_modules_id_fk' AND conrelid = 'public.link_activities'::regclass) THEN
		ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_module_id_link_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."link_modules"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_activities_posted_by_users_id_fk' AND conrelid = 'public.link_activities'::regclass) THEN
		ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_posted_by_users_id_fk" FOREIGN KEY ("posted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_activities_image_id_link_media_id_fk' AND conrelid = 'public.link_activities'::regclass) THEN
		ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_image_id_link_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."link_media"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_activities_proof_id_link_media_id_fk' AND conrelid = 'public.link_activities'::regclass) THEN
		ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_proof_id_link_media_id_fk" FOREIGN KEY ("proof_id") REFERENCES "public"."link_media"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_anchors_target_id_link_targets_id_fk' AND conrelid = 'public.link_anchors'::regclass) THEN
		ALTER TABLE "link_anchors" ADD CONSTRAINT "link_anchors_target_id_link_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."link_targets"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_campaigns_owner_id_users_id_fk' AND conrelid = 'public.link_campaigns'::regclass) THEN
		ALTER TABLE "link_campaigns" ADD CONSTRAINT "link_campaigns_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_campaigns_reviewed_by_users_id_fk' AND conrelid = 'public.link_campaigns'::regclass) THEN
		ALTER TABLE "link_campaigns" ADD CONSTRAINT "link_campaigns_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_credits_campaign_id_link_campaigns_id_fk' AND conrelid = 'public.link_credits'::regclass) THEN
		ALTER TABLE "link_credits" ADD CONSTRAINT "link_credits_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_credits_user_id_users_id_fk' AND conrelid = 'public.link_credits'::regclass) THEN
		ALTER TABLE "link_credits" ADD CONSTRAINT "link_credits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_history_campaign_id_link_campaigns_id_fk' AND conrelid = 'public.link_history'::regclass) THEN
		ALTER TABLE "link_history" ADD CONSTRAINT "link_history_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_history_user_id_users_id_fk' AND conrelid = 'public.link_history'::regclass) THEN
		ALTER TABLE "link_history" ADD CONSTRAINT "link_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_media_campaign_id_link_campaigns_id_fk' AND conrelid = 'public.link_media'::regclass) THEN
		ALTER TABLE "link_media" ADD CONSTRAINT "link_media_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_modules_campaign_id_link_campaigns_id_fk' AND conrelid = 'public.link_modules'::regclass) THEN
		ALTER TABLE "link_modules" ADD CONSTRAINT "link_modules_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_modules_month_id_link_months_id_fk' AND conrelid = 'public.link_modules'::regclass) THEN
		ALTER TABLE "link_modules" ADD CONSTRAINT "link_modules_month_id_link_months_id_fk" FOREIGN KEY ("month_id") REFERENCES "public"."link_months"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_modules_target_id_link_targets_id_fk' AND conrelid = 'public.link_modules'::regclass) THEN
		ALTER TABLE "link_modules" ADD CONSTRAINT "link_modules_target_id_link_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."link_targets"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_months_campaign_id_link_campaigns_id_fk' AND conrelid = 'public.link_months'::regclass) THEN
		ALTER TABLE "link_months" ADD CONSTRAINT "link_months_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_reports_campaign_id_link_campaigns_id_fk' AND conrelid = 'public.link_reports'::regclass) THEN
		ALTER TABLE "link_reports" ADD CONSTRAINT "link_reports_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_reports_created_by_users_id_fk' AND conrelid = 'public.link_reports'::regclass) THEN
		ALTER TABLE "link_reports" ADD CONSTRAINT "link_reports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_reports_published_by_users_id_fk' AND conrelid = 'public.link_reports'::regclass) THEN
		ALTER TABLE "link_reports" ADD CONSTRAINT "link_reports_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_targets_campaign_id_link_campaigns_id_fk' AND conrelid = 'public.link_targets'::regclass) THEN
		ALTER TABLE "link_targets" ADD CONSTRAINT "link_targets_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_targets_month_id_link_months_id_fk' AND conrelid = 'public.link_targets'::regclass) THEN
		ALTER TABLE "link_targets" ADD CONSTRAINT "link_targets_month_id_link_months_id_fk" FOREIGN KEY ("month_id") REFERENCES "public"."link_months"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_activities_campaign_idx" ON "link_activities" USING btree ("campaign_id","month","due_on");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_activities_due_idx" ON "link_activities" USING btree ("status","due_on");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_activities_module_idx" ON "link_activities" USING btree ("module_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_activities_posted_idx" ON "link_activities" USING btree ("status","posted_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_activities_image_idx" ON "link_activities" USING btree ("image_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_activities_proof_idx" ON "link_activities" USING btree ("proof_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "link_activities_manual_uq" ON "link_activities" USING btree ("campaign_id",md5("posted_url" || ' ' || "target_url" || ' ' || coalesce("anchor_text", ''))) WHERE "link_activities"."source" = 'manual';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_campaigns_status_idx" ON "link_campaigns" USING btree ("status","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_campaigns_owner_idx" ON "link_campaigns" USING btree ("owner_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "link_campaigns_number_uq" ON "link_campaigns" USING btree ("number");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_credits_campaign_idx" ON "link_credits" USING btree ("campaign_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_history_campaign_idx" ON "link_history" USING btree ("campaign_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_media_campaign_idx" ON "link_media" USING btree ("campaign_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_modules_campaign_idx" ON "link_modules" USING btree ("campaign_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "link_modules_position_uq" ON "link_modules" USING btree ("month_id","position");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_modules_target_idx" ON "link_modules" USING btree ("target_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "link_months_position_uq" ON "link_months" USING btree ("campaign_id","position");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_reports_campaign_idx" ON "link_reports" USING btree ("campaign_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_targets_campaign_idx" ON "link_targets" USING btree ("campaign_id","position");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "link_targets_month_uq" ON "link_targets" USING btree ("month_id");
--> statement-breakpoint
-- Keep the Supabase Data API locked out of the new tables, like every other table (see 0002).
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['link_campaigns', 'link_months', 'link_targets', 'link_anchors', 'link_modules', 'link_activities', 'link_history', 'link_credits', 'link_media', 'link_reports'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', tbl);
    END IF;
  END LOOP;
END $$;

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gbp_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"google_email" text NOT NULL,
	"refresh_enc" text NOT NULL,
	"scopes" text DEFAULT '' NOT NULL,
	"invited" boolean DEFAULT false NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gbp_invites" (
	"owner_id" uuid PRIMARY KEY NOT NULL,
	"nonce" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gbp_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"account_name" text NOT NULL,
	"location_name" text NOT NULL,
	"client_id" uuid,
	"place_id" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_connections_owner_id_users_id_fk' AND conrelid = 'public.gbp_connections'::regclass) THEN
		ALTER TABLE "gbp_connections" ADD CONSTRAINT "gbp_connections_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_invites_owner_id_users_id_fk' AND conrelid = 'public.gbp_invites'::regclass) THEN
		ALTER TABLE "gbp_invites" ADD CONSTRAINT "gbp_invites_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_locations_connection_id_gbp_connections_id_fk' AND conrelid = 'public.gbp_locations'::regclass) THEN
		ALTER TABLE "gbp_locations" ADD CONSTRAINT "gbp_locations_connection_id_gbp_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."gbp_connections"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_locations_owner_id_users_id_fk' AND conrelid = 'public.gbp_locations'::regclass) THEN
		ALTER TABLE "gbp_locations" ADD CONSTRAINT "gbp_locations_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_locations_client_id_gmb_clients_id_fk' AND conrelid = 'public.gbp_locations'::regclass) THEN
		ALTER TABLE "gbp_locations" ADD CONSTRAINT "gbp_locations_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "gbp_connections_owner_email_idx" ON "gbp_connections" USING btree ("owner_id","google_email");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "gbp_locations_owner_location_idx" ON "gbp_locations" USING btree ("owner_id","location_name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gbp_locations_client_idx" ON "gbp_locations" USING btree ("client_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "site_ignores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"code" text NOT NULL,
	"url_hash" text,
	"url" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "site_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"url" text NOT NULL,
	"hash" text NOT NULL,
	"depth" integer,
	"in_sitemap" boolean DEFAULT false NOT NULL,
	"found_on" text DEFAULT '' NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"data" jsonb
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "site_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_by" uuid NOT NULL,
	"domain" text NOT NULL,
	"start_url" text NOT NULL,
	"settings" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "site_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"phase" text DEFAULT '' NOT NULL,
	"max_pages" integer NOT NULL,
	"pages_crawled" integer DEFAULT 0 NOT NULL,
	"pages_queued" integer DEFAULT 0 NOT NULL,
	"truncated" boolean DEFAULT false NOT NULL,
	"score" integer,
	"findings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" jsonb,
	"extras" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"delta" jsonb,
	"share_token" text,
	"error" text DEFAULT '' NOT NULL,
	"lease_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'site_ignores_project_id_site_projects_id_fk' AND conrelid = 'public.site_ignores'::regclass) THEN
		ALTER TABLE "site_ignores" ADD CONSTRAINT "site_ignores_project_id_site_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_projects"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'site_ignores_created_by_users_id_fk' AND conrelid = 'public.site_ignores'::regclass) THEN
		ALTER TABLE "site_ignores" ADD CONSTRAINT "site_ignores_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'site_pages_run_id_site_runs_id_fk' AND conrelid = 'public.site_pages'::regclass) THEN
		ALTER TABLE "site_pages" ADD CONSTRAINT "site_pages_run_id_site_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."site_runs"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'site_projects_created_by_users_id_fk' AND conrelid = 'public.site_projects'::regclass) THEN
		ALTER TABLE "site_projects" ADD CONSTRAINT "site_projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'site_runs_project_id_site_projects_id_fk' AND conrelid = 'public.site_runs'::regclass) THEN
		ALTER TABLE "site_runs" ADD CONSTRAINT "site_runs_project_id_site_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_projects"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'site_runs_created_by_users_id_fk' AND conrelid = 'public.site_runs'::regclass) THEN
		ALTER TABLE "site_runs" ADD CONSTRAINT "site_runs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'site_runs_share_token_unique' AND conrelid = 'public.site_runs'::regclass) THEN
		ALTER TABLE "site_runs" ADD CONSTRAINT "site_runs_share_token_unique" UNIQUE ("share_token");
	END IF;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_ignores_project_idx" ON "site_ignores" USING btree ("project_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "site_pages_run_hash_uq" ON "site_pages" USING btree ("run_id","hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_pages_queue_idx" ON "site_pages" USING btree ("run_id","done","depth");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_projects_owner_idx" ON "site_projects" USING btree ("created_by","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_runs_project_idx" ON "site_runs" USING btree ("project_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_runs_status_idx" ON "site_runs" USING btree ("status");
--> statement-breakpoint
-- Every team that exists now gets Link Building. Their other tools stay as they are, and an admin can still turn it off under Team.
UPDATE "teams" SET "tools" = "tools" || '["link_building"]'::jsonb WHERE NOT "tools" ? 'link_building';
