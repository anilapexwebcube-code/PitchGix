-- The name and email of who opened a ticket, on the ticket itself. Tickets that exist get them from their user's account.
ALTER TABLE "support_tickets" ADD COLUMN "user_name" text;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD COLUMN "user_email" text;--> statement-breakpoint
UPDATE "support_tickets" SET "user_name" = u."name", "user_email" = u."email" FROM "users" u WHERE u."id" = "support_tickets"."user_id";--> statement-breakpoint
ALTER TABLE "support_tickets" ALTER COLUMN "user_name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "support_tickets" ALTER COLUMN "user_email" SET NOT NULL;
