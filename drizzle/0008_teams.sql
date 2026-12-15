CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"tools" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "team_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "teams_name_uq" ON "teams" USING btree (lower("name"));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Starter teams. Everyone already here keeps the outreach tools they use today.
INSERT INTO "teams" ("name", "tools") VALUES
  ('Outreach', '["outreach"]'::jsonb),
  ('GMB', '["gmb_review_reply","gmb_review_link","gmb_meta_tags","gmb_audit","gmb_grid_scan"]'::jsonb)
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "users" SET "team_id" = (SELECT "id" FROM "teams" WHERE lower("name") = 'outreach' LIMIT 1) WHERE "team_id" IS NULL;--> statement-breakpoint
-- Keep the Supabase Data API locked out of the new table, like every other table (see 0002).
DO $$
BEGIN
  EXECUTE 'ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY';
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON public.teams FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON public.teams FROM authenticated';
  END IF;
END $$;
