CREATE TABLE "box_mails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"mailbox_id" uuid NOT NULL,
	"provider_id" text NOT NULL,
	"message_id_header" text,
	"out" boolean DEFAULT false NOT NULL,
	"from_name" text DEFAULT '' NOT NULL,
	"from_email" text DEFAULT '' NOT NULL,
	"to_line" text DEFAULT '' NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"snippet" text DEFAULT '' NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"labels" text[] DEFAULT '{}'::text[] NOT NULL,
	"files" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "box_thread_labels" (
	"thread_id" uuid NOT NULL,
	"label_id" uuid NOT NULL,
	CONSTRAINT "box_thread_labels_thread_id_label_id_pk" PRIMARY KEY("thread_id","label_id")
);
--> statement-breakpoint
CREATE TABLE "box_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"mailbox_id" uuid NOT NULL,
	"key" text NOT NULL,
	"contact_id" uuid,
	"who" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"snippet" text DEFAULT '' NOT NULL,
	"category" text DEFAULT 'primary' NOT NULL,
	"n" integer DEFAULT 0 NOT NULL,
	"unread" integer DEFAULT 0 NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"got" boolean DEFAULT false NOT NULL,
	"answered" boolean DEFAULT false NOT NULL,
	"inbox" boolean DEFAULT false NOT NULL,
	"starred" boolean DEFAULT false NOT NULL,
	"important" boolean DEFAULT false NOT NULL,
	"spam" boolean DEFAULT false NOT NULL,
	"trash" boolean DEFAULT false NOT NULL,
	"files" boolean DEFAULT false NOT NULL,
	"snoozed_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "mail_feeds" (
	"mailbox_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"state" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"complete" boolean DEFAULT false NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"loaded" integer DEFAULT 0 NOT NULL,
	"checked_at" timestamp with time zone,
	"busy_until" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spam_tests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"mailbox_id" uuid NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "box_mails" ADD CONSTRAINT "box_mails_thread_id_box_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."box_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_mails" ADD CONSTRAINT "box_mails_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_thread_labels" ADD CONSTRAINT "box_thread_labels_thread_id_box_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."box_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_thread_labels" ADD CONSTRAINT "box_thread_labels_label_id_mail_labels_id_fk" FOREIGN KEY ("label_id") REFERENCES "public"."mail_labels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_threads" ADD CONSTRAINT "box_threads_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_threads" ADD CONSTRAINT "box_threads_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_threads" ADD CONSTRAINT "box_threads_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_feeds" ADD CONSTRAINT "mail_feeds_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_feeds" ADD CONSTRAINT "mail_feeds_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spam_tests" ADD CONSTRAINT "spam_tests_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spam_tests" ADD CONSTRAINT "spam_tests_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "box_mails_provider_uq" ON "box_mails" USING btree ("mailbox_id","provider_id");--> statement-breakpoint
CREATE INDEX "inbound_message_idx" ON "inbound_messages" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "box_mails_thread_idx" ON "box_mails" USING btree ("thread_id","at");--> statement-breakpoint
CREATE INDEX "box_thread_labels_label_idx" ON "box_thread_labels" USING btree ("label_id");--> statement-breakpoint
CREATE UNIQUE INDEX "box_threads_key_uq" ON "box_threads" USING btree ("mailbox_id","key");--> statement-breakpoint
CREATE INDEX "box_threads_owner_idx" ON "box_threads" USING btree ("owner_id","last_at");--> statement-breakpoint
CREATE INDEX "box_threads_inbox_idx" ON "box_threads" USING btree ("owner_id","category","last_at") WHERE inbox;--> statement-breakpoint
CREATE INDEX "box_threads_unread_idx" ON "box_threads" USING btree ("owner_id","category") WHERE unread > 0;--> statement-breakpoint
CREATE INDEX "box_threads_contact_idx" ON "box_threads" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "box_threads_snoozed_idx" ON "box_threads" USING btree ("snoozed_until");--> statement-breakpoint
CREATE INDEX "mail_feeds_owner_idx" ON "mail_feeds" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "mail_feeds_checked_idx" ON "mail_feeds" USING btree ("checked_at");--> statement-breakpoint
CREATE INDEX "spam_tests_owner_idx" ON "spam_tests" USING btree ("owner_id","created_at");--> statement-breakpoint
-- Row Level Security for the new tables, the same lock as every other table (see 0002 and 0029)
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['mail_feeds', 'box_threads', 'box_mails', 'box_thread_labels', 'spam_tests'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', tbl);
    END IF;
  END LOOP;
END $$;
