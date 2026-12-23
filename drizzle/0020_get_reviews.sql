CREATE TABLE "gmb_review_asks" (
	"client_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"wait_days" integer DEFAULT 1 NOT NULL,
	"reminder" boolean DEFAULT true NOT NULL,
	"reminder_days" integer DEFAULT 4 NOT NULL,
	"daily_cap" integer DEFAULT 50 NOT NULL,
	"timezone" text NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"reply_to" text DEFAULT '' NOT NULL,
	"mailbox_id" uuid,
	"hook_token" text,
	"page_token" text NOT NULL,
	"last_error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gmb_review_asks_hook_token_unique" UNIQUE("hook_token"),
	CONSTRAINT "gmb_review_asks_page_token_unique" UNIQUE("page_token")
);
--> statement-breakpoint
CREATE TABLE "gmb_review_customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"timezone" text DEFAULT '' NOT NULL,
	"source" text NOT NULL,
	"job_date" date,
	"status" text DEFAULT 'new' NOT NULL,
	"next_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"asked_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"reviewer" text DEFAULT '' NOT NULL,
	"reviewed_at" timestamp with time zone,
	"error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gmb_review_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"contact" text DEFAULT '' NOT NULL,
	"note" text NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gmb_review_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"customer_id" uuid,
	"sent_by" uuid,
	"channel" text NOT NULL,
	"reminder" boolean DEFAULT false NOT NULL,
	"auto" boolean DEFAULT false NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"status" text NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"message_id" uuid,
	"review_id" uuid,
	"reviewer" text DEFAULT '' NOT NULL,
	"reviewed_at" timestamp with time zone,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gmb_review_asks" ADD CONSTRAINT "gmb_review_asks_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_asks" ADD CONSTRAINT "gmb_review_asks_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_customers" ADD CONSTRAINT "gmb_review_customers_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_notes" ADD CONSTRAINT "gmb_review_notes_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_requests" ADD CONSTRAINT "gmb_review_requests_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_requests" ADD CONSTRAINT "gmb_review_requests_customer_id_gmb_review_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."gmb_review_customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_requests" ADD CONSTRAINT "gmb_review_requests_sent_by_users_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_requests" ADD CONSTRAINT "gmb_review_requests_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_review_requests" ADD CONSTRAINT "gmb_review_requests_review_id_gmb_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."gmb_reviews"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gmb_review_customers_email_idx" ON "gmb_review_customers" USING btree ("client_id","email");--> statement-breakpoint
CREATE INDEX "gmb_review_customers_due_idx" ON "gmb_review_customers" USING btree ("next_at");--> statement-breakpoint
CREATE INDEX "gmb_review_notes_client_idx" ON "gmb_review_notes" USING btree ("client_id","created_at");--> statement-breakpoint
CREATE INDEX "gmb_review_requests_client_idx" ON "gmb_review_requests" USING btree ("client_id","created_at");--> statement-breakpoint
CREATE INDEX "gmb_review_requests_message_idx" ON "gmb_review_requests" USING btree ("message_id");