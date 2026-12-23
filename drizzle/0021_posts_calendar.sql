CREATE TABLE "gmb_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"created_by" uuid,
	"token" text NOT NULL,
	"data" "bytea" NOT NULL,
	"bytes" integer NOT NULL,
	"source" text NOT NULL,
	"google_name" text DEFAULT '' NOT NULL,
	"library" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gmb_photos_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "gmb_post_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"created_by" uuid,
	"token" text NOT NULL,
	"month" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"opened_at" timestamp with time zone,
	"emailed_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"off_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gmb_post_approvals_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "gmb_post_plans" (
	"client_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"saved" boolean DEFAULT false NOT NULL,
	"timezone" text NOT NULL,
	"days" jsonb DEFAULT '[2,5]'::jsonb NOT NULL,
	"monthly" boolean DEFAULT false NOT NULL,
	"hour" integer DEFAULT 10 NOT NULL,
	"topics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"image_mode" text DEFAULT 'none' NOT NULL,
	"cta" text DEFAULT 'none' NOT NULL,
	"approve" boolean DEFAULT true NOT NULL,
	"skipped" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"next_fill_at" timestamp with time zone,
	"last_error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gmb_posts" ALTER COLUMN "image" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "gmb_posts" ALTER COLUMN "scheduled_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD COLUMN "topic" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD COLUMN "photo_id" uuid;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD COLUMN "cta" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD COLUMN "picture_due" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD COLUMN "plan_day" date;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD COLUMN "returned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD COLUMN "return_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "gmb_photos" ADD CONSTRAINT "gmb_photos_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_photos" ADD CONSTRAINT "gmb_photos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_post_approvals" ADD CONSTRAINT "gmb_post_approvals_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_post_approvals" ADD CONSTRAINT "gmb_post_approvals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_post_plans" ADD CONSTRAINT "gmb_post_plans_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gmb_photos_client_idx" ON "gmb_photos" USING btree ("client_id","created_at");--> statement-breakpoint
CREATE INDEX "gmb_post_approvals_client_idx" ON "gmb_post_approvals" USING btree ("client_id","month");--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD CONSTRAINT "gmb_posts_photo_id_gmb_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."gmb_photos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gmb_posts_plan_day_idx" ON "gmb_posts" USING btree ("client_id","plan_day");--> statement-breakpoint
-- every post so far was made from a review, with the business's website as its Learn more button
UPDATE "gmb_posts" SET "source" = 'review', "cta" = CASE WHEN "cta_url" <> '' THEN 'learn_more' ELSE 'none' END WHERE "image" IS NOT NULL;
