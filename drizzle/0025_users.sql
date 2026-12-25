CREATE TABLE "user_stats" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"businesses" integer DEFAULT 0 NOT NULL,
	"checks" integer DEFAULT 0 NOT NULL,
	"contacts" integer DEFAULT 0 NOT NULL,
	"campaigns" integer DEFAULT 0 NOT NULL,
	"waiting" integer DEFAULT 0 NOT NULL,
	"last_active_at" timestamp with time zone,
	"counted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "deals_owner_idx";--> statement-breakpoint
DROP INDEX "gmb_clients_owner_idx";--> statement-breakpoint
DROP INDEX "messages_contact_idx";--> statement-breakpoint
DROP INDEX "templates_owner_idx";--> statement-breakpoint
ALTER TABLE "user_stats" ADD CONSTRAINT "user_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_stats_counted_idx" ON "user_stats" USING btree ("counted_at");--> statement-breakpoint
CREATE INDEX "ai_usage_user_idx" ON "ai_usage" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "audit_user_idx" ON "audit_log" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "audit_action_idx" ON "audit_log" USING btree ("action","id");--> statement-breakpoint
CREATE INDEX "contacts_owner_created_idx" ON "contacts" USING btree ("created_by","created_at","id");--> statement-breakpoint
CREATE INDEX "deals_updated_idx" ON "deals" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "desk_queries_created_idx" ON "desk_queries" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "events_mailbox_idx" ON "events" USING btree ("mailbox_id","created_at");--> statement-breakpoint
CREATE INDEX "gmb_clients_updated_idx" ON "gmb_clients" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "gmb_clients_place_idx" ON "gmb_clients" USING btree ("place_id") WHERE "gmb_clients"."place_id" <> '';--> statement-breakpoint
CREATE INDEX "gmb_reviews_at_idx" ON "gmb_reviews" USING btree ("reviewed_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "inbound_mailbox_idx" ON "inbound_messages" USING btree ("mailbox_id","received_at");--> statement-breakpoint
CREATE INDEX "deals_owner_idx" ON "deals" USING btree ("owner_id","updated_at");--> statement-breakpoint
CREATE INDEX "gmb_clients_owner_idx" ON "gmb_clients" USING btree ("created_by","updated_at");--> statement-breakpoint
CREATE INDEX "messages_contact_idx" ON "messages" USING btree ("contact_id","sent_at");--> statement-breakpoint
CREATE INDEX "templates_owner_idx" ON "templates" USING btree ("created_by","updated_at");