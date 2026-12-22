-- Not a migration of its own: scripts/repair-link-building.ts runs it on a database where the Link Building
-- tables were made by 0013_link_building of the Tool_Campaigns branch. It adds what 0016_link_building has on top.
ALTER TABLE "link_media" DROP CONSTRAINT "link_media_kind_ck";--> statement-breakpoint
ALTER TABLE "link_activities" ALTER COLUMN "month" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "link_activities" ADD COLUMN "source" text DEFAULT 'plan' NOT NULL;--> statement-breakpoint
ALTER TABLE "link_activities" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "link_activities" ADD COLUMN "image_id" uuid;--> statement-breakpoint
ALTER TABLE "link_activities" ADD COLUMN "health" text;--> statement-breakpoint
ALTER TABLE "link_activities" ADD COLUMN "page_check" jsonb;--> statement-breakpoint
ALTER TABLE "link_activities" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "link_media" ADD COLUMN "alt" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "link_media" ADD COLUMN "width" integer;--> statement-breakpoint
ALTER TABLE "link_media" ADD COLUMN "height" integer;--> statement-breakpoint
ALTER TABLE "link_media" ADD COLUMN "sha256" text;--> statement-breakpoint
ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_image_id_link_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."link_media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "link_activities_posted_idx" ON "link_activities" USING btree ("status","posted_at");--> statement-breakpoint
CREATE INDEX "link_activities_image_idx" ON "link_activities" USING btree ("image_id");--> statement-breakpoint
CREATE UNIQUE INDEX "link_activities_manual_uq" ON "link_activities" USING btree ("campaign_id",md5("posted_url" || ' ' || "target_url" || ' ' || coalesce("anchor_text", ''))) WHERE "link_activities"."source" = 'manual';--> statement-breakpoint
ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_source_ck" CHECK ("link_activities"."source" = 'manual' or ("link_activities"."source" = 'plan' and "link_activities"."month" is not null));--> statement-breakpoint
ALTER TABLE "link_activities" ADD CONSTRAINT "link_activities_health_ck" CHECK ("link_activities"."health" in ('ok', 'warning', 'broken'));--> statement-breakpoint
ALTER TABLE "link_media" ADD CONSTRAINT "link_media_kind_ck" CHECK ("link_media"."kind" in ('logo', 'gallery', 'link'));
