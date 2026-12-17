CREATE TABLE "grid_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scan_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"keyword" text NOT NULL,
	"data" jsonb NOT NULL,
	"done" integer DEFAULT 0 NOT NULL,
	"avg_rank" numeric(5, 2),
	"ai" jsonb
);
--> statement-breakpoint
CREATE TABLE "grid_scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"config" jsonb NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"lease_until" timestamp with time zone,
	"wait_until" timestamp with time zone,
	"limit_hits" integer DEFAULT 0 NOT NULL,
	"schedule_id" uuid,
	"share_token" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "grid_scans_share_token_unique" UNIQUE("share_token")
);
--> statement-breakpoint
CREATE TABLE "grid_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"config" jsonb NOT NULL,
	"rule" jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"email_me" boolean DEFAULT false NOT NULL,
	"next_run_at" timestamp with time zone NOT NULL,
	"last_run_at" timestamp with time zone,
	"last_error" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "grid_usage" (
	"month" text PRIMARY KEY NOT NULL,
	"used" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "grid_results" ADD CONSTRAINT "grid_results_scan_id_grid_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."grid_scans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grid_scans" ADD CONSTRAINT "grid_scans_schedule_id_grid_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."grid_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grid_scans" ADD CONSTRAINT "grid_scans_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grid_schedules" ADD CONSTRAINT "grid_schedules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "grid_results_scan_pos_uq" ON "grid_results" USING btree ("scan_id","position");--> statement-breakpoint
CREATE INDEX "grid_scans_created_idx" ON "grid_scans" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "grid_scans_status_idx" ON "grid_scans" USING btree ("status");--> statement-breakpoint
CREATE INDEX "grid_schedules_due_idx" ON "grid_schedules" USING btree ("next_run_at");--> statement-breakpoint
-- Keep the Supabase Data API locked out of the new tables, like every other table (see 0002).
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['grid_scans', 'grid_results', 'grid_schedules', 'grid_usage'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', tbl);
    END IF;
  END LOOP;
END $$;
