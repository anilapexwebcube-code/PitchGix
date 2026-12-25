CREATE TABLE "box_texts" (
	"mail_id" uuid PRIMARY KEY NOT NULL,
	"html" text DEFAULT '' NOT NULL,
	"to_line" text DEFAULT '' NOT NULL,
	"cc_line" text DEFAULT '' NOT NULL,
	"files" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mail_changes" (
	"id" serial PRIMARY KEY NOT NULL,
	"mailbox_id" uuid NOT NULL,
	"mail_id" uuid NOT NULL,
	"add" text[] NOT NULL,
	"drop" text[] NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"busy_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "mail_label_links" (
	"mailbox_id" uuid NOT NULL,
	"remote" text NOT NULL,
	"name" text NOT NULL,
	"label_id" uuid,
	CONSTRAINT "mail_label_links_mailbox_id_remote_pk" PRIMARY KEY("mailbox_id","remote")
);
--> statement-breakpoint
ALTER TABLE "mail_feeds" ADD COLUMN "write" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "box_texts" ADD CONSTRAINT "box_texts_mail_id_box_mails_id_fk" FOREIGN KEY ("mail_id") REFERENCES "public"."box_mails"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_changes" ADD CONSTRAINT "mail_changes_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_changes" ADD CONSTRAINT "mail_changes_mail_id_box_mails_id_fk" FOREIGN KEY ("mail_id") REFERENCES "public"."box_mails"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_label_links" ADD CONSTRAINT "mail_label_links_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_label_links" ADD CONSTRAINT "mail_label_links_label_id_mail_labels_id_fk" FOREIGN KEY ("label_id") REFERENCES "public"."mail_labels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_changes_mailbox_idx" ON "mail_changes" USING btree ("mailbox_id","id");--> statement-breakpoint
CREATE INDEX "mail_changes_mail_idx" ON "mail_changes" USING btree ("mail_id");--> statement-breakpoint
CREATE INDEX "mail_label_links_label_idx" ON "mail_label_links" USING btree ("label_id");--> statement-breakpoint
CREATE INDEX "box_mails_header_idx" ON "box_mails" USING btree ("mailbox_id","message_id_header");--> statement-breakpoint
CREATE INDEX "box_mails_draft_idx" ON "box_mails" USING btree ("mailbox_id","at") WHERE 'DRAFT' = ANY(labels);