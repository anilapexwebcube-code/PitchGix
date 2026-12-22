CREATE TABLE "link_reports" (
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
ALTER TABLE "link_campaigns" DROP CONSTRAINT "link_campaigns_status_ck";--> statement-breakpoint
ALTER TABLE "link_campaigns" DROP CONSTRAINT "link_campaigns_launched_ck";--> statement-breakpoint
ALTER TABLE "link_media" DROP CONSTRAINT "link_media_kind_ck";--> statement-breakpoint
ALTER TABLE "link_activities" ADD COLUMN "lost_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "link_activities" ADD COLUMN "proof_id" uuid;--> statement-breakpoint
ALTER TABLE "link_campaigns" ADD COLUMN "number" integer NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "link_campaigns_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "link_campaigns" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "link_campaigns" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "link_campaigns" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "link_campaigns" ADD COLUMN "reject_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "link_reports" ADD CONSTRAINT "link_reports_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_reports" ADD CONSTRAINT "link_reports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_reports" ADD CONSTRAINT "link_reports_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "link_reports_campaign_idx" ON "link_reports" USING btree ("campaign_id","created_at");--> statement-breakpoint
ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_proof_id_link_media_id_fk" FOREIGN KEY ("proof_id") REFERENCES "public"."link_media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_campaigns" ADD CONSTRAINT "link_campaigns_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "link_activities_proof_idx" ON "link_activities" USING btree ("proof_id");--> statement-breakpoint
CREATE UNIQUE INDEX "link_campaigns_number_uq" ON "link_campaigns" USING btree ("number");--> statement-breakpoint
ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_lost_ck" CHECK ("link_activities"."lost_at" is null or "link_activities"."status" = 'posted');--> statement-breakpoint
ALTER TABLE "link_campaigns" ADD CONSTRAINT "link_campaigns_status_ck" CHECK ("link_campaigns"."status" in ('draft', 'submitted', 'review', 'approved', 'rejected', 'active', 'paused', 'completed'));--> statement-breakpoint
ALTER TABLE "link_campaigns" ADD CONSTRAINT "link_campaigns_launched_ck" CHECK ("link_campaigns"."status" in ('draft', 'submitted', 'review', 'approved', 'rejected') or ("link_campaigns"."launched_at" is not null and "link_campaigns"."start_date" is not null and "link_campaigns"."rates" is not null));--> statement-breakpoint
ALTER TABLE "link_media" ADD CONSTRAINT "link_media_kind_ck" CHECK ("link_media"."kind" in ('logo', 'gallery', 'link', 'proof'));--> statement-breakpoint
-- Campaigns launched before there was an approval count as submitted on the day they were launched.
UPDATE "link_campaigns" SET "submitted_at" = "launched_at" WHERE "launched_at" IS NOT NULL;
--> statement-breakpoint
-- Keep the Supabase Data API locked out of the new table, like every other table (see 0002).
DO $$
BEGIN
  ALTER TABLE public.link_reports ENABLE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.link_reports FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.link_reports FROM authenticated;
  END IF;
END $$;
