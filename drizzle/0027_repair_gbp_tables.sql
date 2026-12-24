CREATE TABLE IF NOT EXISTS "gbp_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"google_email" text NOT NULL,
	"refresh_enc" text NOT NULL,
	"scopes" text DEFAULT '' NOT NULL,
	"invited" boolean DEFAULT false NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gbp_invites" (
	"owner_id" uuid PRIMARY KEY NOT NULL,
	"nonce" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gbp_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"account_name" text NOT NULL,
	"location_name" text NOT NULL,
	"client_id" uuid,
	"place_id" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_connections_owner_id_users_id_fk' AND conrelid = 'public.gbp_connections'::regclass) THEN
		ALTER TABLE "gbp_connections" ADD CONSTRAINT "gbp_connections_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_invites_owner_id_users_id_fk' AND conrelid = 'public.gbp_invites'::regclass) THEN
		ALTER TABLE "gbp_invites" ADD CONSTRAINT "gbp_invites_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_locations_connection_id_gbp_connections_id_fk' AND conrelid = 'public.gbp_locations'::regclass) THEN
		ALTER TABLE "gbp_locations" ADD CONSTRAINT "gbp_locations_connection_id_gbp_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."gbp_connections"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_locations_owner_id_users_id_fk' AND conrelid = 'public.gbp_locations'::regclass) THEN
		ALTER TABLE "gbp_locations" ADD CONSTRAINT "gbp_locations_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gbp_locations_client_id_gmb_clients_id_fk' AND conrelid = 'public.gbp_locations'::regclass) THEN
		ALTER TABLE "gbp_locations" ADD CONSTRAINT "gbp_locations_client_id_gmb_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."gmb_clients"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "gbp_connections_owner_email_idx" ON "gbp_connections" USING btree ("owner_id","google_email");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "gbp_locations_owner_location_idx" ON "gbp_locations" USING btree ("owner_id","location_name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gbp_locations_client_idx" ON "gbp_locations" USING btree ("client_id");