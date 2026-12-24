ALTER TABLE "change_requests" ALTER COLUMN "branch_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "change_requests" ADD COLUMN "tree_id" uuid;--> statement-breakpoint
UPDATE "change_requests" cr SET "tree_id" = b."tree_id" FROM "branches" b WHERE b."id" = cr."branch_id";--> statement-breakpoint
DELETE FROM "change_requests" WHERE "tree_id" IS NULL;--> statement-breakpoint
ALTER TABLE "change_requests" ALTER COLUMN "tree_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_tree_id_trees_id_fk" FOREIGN KEY ("tree_id") REFERENCES "public"."trees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cr_tree_idx" ON "change_requests" USING btree ("tree_id","status");