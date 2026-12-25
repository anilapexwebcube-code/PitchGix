-- Safe on a database that already has these tables from the Contact Us or Link Building branch.
CREATE TABLE IF NOT EXISTS "contact_enquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"subject" text NOT NULL,
	"type" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_enquiries_type_check" CHECK ("contact_enquiries"."type" IN ('General Support', 'Technical Issues', 'Campaign Management', 'Account Issues', 'Other'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "link_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid,
	"campaign_number" integer NOT NULL,
	"campaign_name" text NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reply" text DEFAULT '' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_requests_kind_ck" CHECK ("link_requests"."kind" in ('improvement', 'deletion')),
	CONSTRAINT "link_requests_status_ck" CHECK ("link_requests"."status" in ('pending', 'approved', 'rejected', 'closed') or ("link_requests"."status" = 'completed' and "link_requests"."kind" = 'improvement'))
);
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_requests_campaign_id_link_campaigns_id_fk' AND conrelid = 'public.link_requests'::regclass) THEN
		ALTER TABLE "link_requests" ADD CONSTRAINT "link_requests_campaign_id_link_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."link_campaigns"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_requests_user_id_users_id_fk' AND conrelid = 'public.link_requests'::regclass) THEN
		ALTER TABLE "link_requests" ADD CONSTRAINT "link_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'link_requests_decided_by_users_id_fk' AND conrelid = 'public.link_requests'::regclass) THEN
		ALTER TABLE "link_requests" ADD CONSTRAINT "link_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contact_enquiries_created_idx" ON "contact_enquiries" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_requests_user_idx" ON "link_requests" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_requests_status_idx" ON "link_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "link_requests_campaign_idx" ON "link_requests" USING btree ("campaign_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "link_requests_pending_uq" ON "link_requests" USING btree ("campaign_id","kind") WHERE "link_requests"."status" = 'pending';--> statement-breakpoint
-- Keep the Supabase Data API locked out of the new tables, like every other table (see 0002).
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['contact_enquiries', 'link_requests'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', tbl);
    END IF;
  END LOOP;
END $$;
