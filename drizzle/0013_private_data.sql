-- Every user's data is now private. Rows that have no owner yet (made before owners were
-- recorded, or whose user was deleted) go to the first admin, who can see everything anyway.
UPDATE "mailboxes" SET "owner_id" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "owner_id" IS NULL;--> statement-breakpoint
UPDATE "contacts" SET "created_by" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "created_by" IS NULL;--> statement-breakpoint
UPDATE "lists" SET "created_by" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "created_by" IS NULL;--> statement-breakpoint
UPDATE "templates" SET "created_by" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "created_by" IS NULL;--> statement-breakpoint
UPDATE "campaigns" SET "owner_id" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "owner_id" IS NULL;--> statement-breakpoint
-- deals opened from a reply had no owner: they belong to the owner of their contact
UPDATE "deals" SET "owner_id" = c."created_by" FROM "contacts" c WHERE "deals"."contact_id" = c."id" AND "deals"."owner_id" IS NULL;--> statement-breakpoint
UPDATE "deals" SET "owner_id" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "owner_id" IS NULL;--> statement-breakpoint
UPDATE "knowledge_facts" SET "created_by" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "created_by" IS NULL;--> statement-breakpoint
UPDATE "gmb_clients" SET "created_by" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "created_by" IS NULL;--> statement-breakpoint
UPDATE "gmb_audits" SET "created_by" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "created_by" IS NULL;--> statement-breakpoint
UPDATE "grid_schedules" SET "created_by" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "created_by" IS NULL;--> statement-breakpoint
UPDATE "grid_scans" SET "created_by" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "created_by" IS NULL;--> statement-breakpoint
DROP INDEX "contacts_email_uq";--> statement-breakpoint
CREATE INDEX "campaigns_owner_idx" ON "campaigns" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contacts_owner_email_uq" ON "contacts" USING btree ("created_by",lower("email"));--> statement-breakpoint
CREATE INDEX "deals_owner_idx" ON "deals" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "gmb_clients_owner_idx" ON "gmb_clients" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "grid_scans_owner_idx" ON "grid_scans" USING btree ("created_by","created_at");--> statement-breakpoint
CREATE INDEX "grid_schedules_owner_idx" ON "grid_schedules" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "knowledge_owner_idx" ON "knowledge_facts" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "lists_owner_idx" ON "lists" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "mailboxes_owner_idx" ON "mailboxes" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "templates_owner_idx" ON "templates" USING btree ("created_by");