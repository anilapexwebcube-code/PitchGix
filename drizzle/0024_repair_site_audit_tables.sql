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