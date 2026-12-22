CREATE TABLE "audit_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"widget_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"business" jsonb NOT NULL,
	"options" jsonb NOT NULL,
	"stage" text DEFAULT 'pending' NOT NULL,
	"tier" text DEFAULT 'free' NOT NULL,
	"auto_run" boolean DEFAULT false NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"client_id" uuid,
	"audit_id" uuid,
	"deep_id" uuid,
	"score" integer,
	"audit_score" integer,
	"referrer" text DEFAULT '' NOT NULL,
	"ip_hash" text DEFAULT '' NOT NULL,
	"received_mail_at" timestamp with time zone,
	"owner_mail_at" timestamp with time zone,
	"emailed_at" timestamp with time zone,
	"error" text DEFAULT '' NOT NULL,
	"lease_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_widgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"public_key" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"approval_mode" text DEFAULT 'manual' NOT NULL,
	"daily_limit" integer DEFAULT 50 NOT NULL,
	"auto_daily_max" integer DEFAULT 10 NOT NULL,
	"auto_send_report" boolean DEFAULT true NOT NULL,
	"notify_owner" boolean DEFAULT true NOT NULL,
	"brand_name" text DEFAULT '' NOT NULL,
	"brand_color" text DEFAULT '#7c3aed' NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"allowed_sites" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mailbox_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_widgets_public_key_unique" UNIQUE("public_key")
);
--> statement-breakpoint
ALTER TABLE "gmb_deep_audits" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_widget_id_audit_widgets_id_fk" FOREIGN KEY ("widget_id") REFERENCES "public"."audit_widgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_audit_id_gmb_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."gmb_audits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_deep_id_gmb_deep_audits_id_fk" FOREIGN KEY ("deep_id") REFERENCES "public"."gmb_deep_audits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_widgets" ADD CONSTRAINT "audit_widgets_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_widgets" ADD CONSTRAINT "audit_widgets_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_requests_owner_idx" ON "audit_requests" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_requests_widget_idx" ON "audit_requests" USING btree ("widget_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_requests_stage_idx" ON "audit_requests" USING btree ("stage");--> statement-breakpoint
CREATE INDEX "audit_widgets_owner_idx" ON "audit_widgets" USING btree ("owner_id","created_at");--> statement-breakpoint
ALTER TABLE "gmb_deep_audits" ADD CONSTRAINT "gmb_deep_audits_share_token_unique" UNIQUE("share_token");