CREATE TABLE "birdeye_filters" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"filters" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gbp_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gbp_daily" (
	"client_id" uuid NOT NULL,
	"day" date NOT NULL,
	"search" integer DEFAULT 0 NOT NULL,
	"maps" integer DEFAULT 0 NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	"website" integer DEFAULT 0 NOT NULL,
	"directions" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "gbp_daily_client_id_day_pk" PRIMARY KEY("client_id","day")
);
--> statement-breakpoint
CREATE TABLE "gbp_health" (
	"client_id" uuid PRIMARY KEY NOT NULL,
	"location_name" text NOT NULL,
	"status" text,
	"since" timestamp with time zone,
	"seen" text,
	"checked_at" timestamp with time zone,
	"numbers_at" timestamp with time zone,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dropped_at" timestamp with time zone,
	"error" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gmb_workspace_items" (
	"client_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gmb_workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "birdeye_filters" ADD CONSTRAINT "birdeye_filters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gbp_alerts" ADD CONSTRAINT "gbp_alerts_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gbp_daily" ADD CONSTRAINT "gbp_daily_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gbp_health" ADD CONSTRAINT "gbp_health_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_workspace_items" ADD CONSTRAINT "gmb_workspace_items_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_workspace_items" ADD CONSTRAINT "gmb_workspace_items_workspace_id_gmb_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."gmb_workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gmb_workspaces" ADD CONSTRAINT "gmb_workspaces_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gbp_alerts_client_idx" ON "gbp_alerts" USING btree ("client_id","created_at");--> statement-breakpoint
CREATE INDEX "gbp_health_next_idx" ON "gbp_health" USING btree ("next_at");--> statement-breakpoint
CREATE INDEX "gmb_workspace_items_workspace_idx" ON "gmb_workspace_items" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "gmb_workspaces_owner_name_idx" ON "gmb_workspaces" USING btree ("owner_id",lower("name"));