ALTER TYPE "public"."succession_status" ADD VALUE 'revoked';--> statement-breakpoint
ALTER TABLE "successions" ADD COLUMN "previous_head_user_id" uuid;--> statement-breakpoint
ALTER TABLE "successions" ADD COLUMN "previous_second_user_id" uuid;--> statement-breakpoint
ALTER TABLE "successions" ADD COLUMN "revocable_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "successions" ADD CONSTRAINT "successions_previous_head_user_id_users_id_fk" FOREIGN KEY ("previous_head_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "successions" ADD CONSTRAINT "successions_previous_second_user_id_users_id_fk" FOREIGN KEY ("previous_second_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;