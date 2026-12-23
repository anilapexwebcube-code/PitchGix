CREATE TABLE "gmb_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"review_id" uuid,
	"created_by" uuid,
	"text" text NOT NULL,
	"image" jsonb NOT NULL,
	"cta_url" text DEFAULT '' NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"google_name" text DEFAULT '' NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"posted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gmb_reply_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"name" text NOT NULL,
	"stars" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gmb_review_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"status" text DEFAULT 'writing' NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"auto" boolean DEFAULT true NOT NULL,
	"emailed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "gmb_review_inboxes" (
	"client_id" uuid PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"average_rating" real,
	"total" integer,
	"tracking_since" timestamp with time zone DEFAULT now() NOT NULL,
	"last_read_at" timestamp with time zone,
	"full_read_at" timestamp with time zone,
	"last_error" text DEFAULT '' NOT NULL,
	"auto" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"auto_since" timestamp with time zone,
	"mailbox_id" uuid,
	"digest_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "gmb_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"source" text NOT NULL,
	"key" text NOT NULL,
	"reviewer" text DEFAULT '' NOT NULL,
	"photo" text DEFAULT '' NOT NULL,
	"stars" integer DEFAULT 0 NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"reviewed_at" timestamp with time zone,
	"date_exact" boolean DEFAULT true NOT NULL,
	"google_updated_at" timestamp with time zone,
	"reply" text DEFAULT '' NOT NULL,
	"reply_at" timestamp with time zone,
	"reply_state" text DEFAULT '' NOT NULL,
	"reply_reason" text DEFAULT '' NOT NULL,
	"reply_url" text DEFAULT '' NOT NULL,
	"history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD CONSTRAINT "gmb_posts_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD CONSTRAINT "gmb_posts_review_id_gmb_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."gmb_reviews"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_posts" ADD CONSTRAINT "gmb_posts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_reply_templates" ADD CONSTRAINT "gmb_reply_templates_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_drafts" ADD CONSTRAINT "gmb_review_drafts_review_id_gmb_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."gmb_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_drafts" ADD CONSTRAINT "gmb_review_drafts_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_inboxes" ADD CONSTRAINT "gmb_review_inboxes_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_inboxes" ADD CONSTRAINT "gmb_review_inboxes_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_reviews" ADD CONSTRAINT "gmb_reviews_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gmb_posts_client_idx" ON "gmb_posts" USING btree ("client_id","scheduled_at");--> statement-breakpoint
CREATE INDEX "gmb_posts_due_idx" ON "gmb_posts" USING btree ("status","scheduled_at");--> statement-breakpoint
CREATE INDEX "gmb_reply_templates_client_idx" ON "gmb_reply_templates" USING btree ("client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "gmb_review_drafts_review_idx" ON "gmb_review_drafts" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "gmb_review_drafts_client_idx" ON "gmb_review_drafts" USING btree ("client_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "gmb_reviews_client_key_idx" ON "gmb_reviews" USING btree ("client_id","source","key");--> statement-breakpoint
CREATE INDEX "gmb_reviews_client_at_idx" ON "gmb_reviews" USING btree ("client_id","reviewed_at");