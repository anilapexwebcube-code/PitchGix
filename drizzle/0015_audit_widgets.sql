CREATE TABLE "audit_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"widget_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"business" jsonb NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'checking' NOT NULL,
	"decision" text DEFAULT 'new' NOT NULL,
	"client_id" uuid,
	"audit_id" uuid,
	"deep_id" uuid,
	"score" integer,
	"source" text DEFAULT '' NOT NULL,
	"ip_hash" text DEFAULT '' NOT NULL,
	"token_hash" text NOT NULL,
	"emailed_at" timestamp with time zone,
	"error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_widgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"public_key" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"mode" text DEFAULT 'instant' NOT NULL,
	"daily_limit" integer DEFAULT 20 NOT NULL,
	"brand_name" text DEFAULT '' NOT NULL,
	"brand_color" text DEFAULT '#006cd9' NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"heading" text DEFAULT '' NOT NULL,
	"intro" text DEFAULT '' NOT NULL,
	"button_text" text DEFAULT '' NOT NULL,
	"thanks_text" text DEFAULT '' NOT NULL,
	"ask_phone" boolean DEFAULT false NOT NULL,
	"allowed_sites" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mailbox_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_widgets_public_key_unique" UNIQUE("public_key")
);
--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_widget_id_audit_widgets_id_fk" FOREIGN KEY ("widget_id") REFERENCES "public"."audit_widgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_audit_id_gmb_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."gmb_audits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_requests" ADD CONSTRAINT "audit_requests_deep_id_gmb_deep_audits_id_fk" FOREIGN KEY ("deep_id") REFERENCES "public"."gmb_deep_audits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_widgets" ADD CONSTRAINT "audit_widgets_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_widgets" ADD CONSTRAINT "audit_widgets_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_requests_owner_idx" ON "audit_requests" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_requests_widget_idx" ON "audit_requests" USING btree ("widget_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_widgets_owner_idx" ON "audit_widgets" USING btree ("owner_id","created_at");