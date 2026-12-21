CREATE TABLE "gmb_deep_audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"audit_id" uuid,
	"scan_id" uuid,
	"name" text DEFAULT '' NOT NULL,
	"rivals" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"goal" text DEFAULT 'visibility' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "gmb_deep_audits" ADD CONSTRAINT "gmb_deep_audits_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_deep_audits" ADD CONSTRAINT "gmb_deep_audits_audit_id_gmb_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."gmb_audits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_deep_audits" ADD CONSTRAINT "gmb_deep_audits_scan_id_grid_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."grid_scans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_deep_audits" ADD CONSTRAINT "gmb_deep_audits_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gmb_deep_audits_owner_idx" ON "gmb_deep_audits" USING btree ("created_by","created_at");--> statement-breakpoint
CREATE INDEX "gmb_deep_audits_client_idx" ON "gmb_deep_audits" USING btree ("client_id","created_at");