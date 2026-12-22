CREATE TYPE "public"."member_status" AS ENUM('active', 'pending');--> statement-breakpoint
CREATE TABLE "tree_members" (
	"tree_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "user_role" DEFAULT 'editor' NOT NULL,
	"status" "member_status" DEFAULT 'active' NOT NULL,
	"person_id" uuid,
	"message" text,
	"requested_branch_id" uuid,
	"decided_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tree_members_tree_id_user_id_pk" PRIMARY KEY("tree_id","user_id"),
	CONSTRAINT "tree_members_person_id_unique" UNIQUE("person_id")
);
--> statement-breakpoint
ALTER TABLE "account_tokens" ADD COLUMN "tree_id" uuid;--> statement-breakpoint
ALTER TABLE "trees" ADD COLUMN "surname" text;--> statement-breakpoint
ALTER TABLE "trees" ADD COLUMN "origin" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "current_tree_id" uuid;--> statement-breakpoint
ALTER TABLE "tree_members" ADD CONSTRAINT "tree_members_tree_id_trees_id_fk" FOREIGN KEY ("tree_id") REFERENCES "public"."trees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_members" ADD CONSTRAINT "tree_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_members" ADD CONSTRAINT "tree_members_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tree_members" ADD CONSTRAINT "tree_members_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tree_members_user_idx" ON "tree_members" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "account_tokens" ADD CONSTRAINT "account_tokens_tree_id_trees_id_fk" FOREIGN KEY ("tree_id") REFERENCES "public"."trees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_current_tree_id_trees_id_fk" FOREIGN KEY ("current_tree_id") REFERENCES "public"."trees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trees_surname_idx" ON "trees" USING btree (lower("surname"));--> statement-breakpoint
-- Move existing accounts into the existing family (there was one shared tree before).
INSERT INTO "trees" ("name") SELECT 'Our family tree' WHERE NOT EXISTS (SELECT 1 FROM "trees") AND EXISTS (SELECT 1 FROM "users");--> statement-breakpoint
INSERT INTO "tree_members" ("tree_id", "user_id", "role", "status", "person_id")
SELECT (SELECT "id" FROM "trees" ORDER BY "created_at" LIMIT 1), "id", "role", 'active', "person_id" FROM "users"
WHERE EXISTS (SELECT 1 FROM "trees");--> statement-breakpoint
UPDATE "users" SET "current_tree_id" = (SELECT "id" FROM "trees" ORDER BY "created_at" LIMIT 1);--> statement-breakpoint
UPDATE "account_tokens" SET "tree_id" = (SELECT "id" FROM "trees" ORDER BY "created_at" LIMIT 1) WHERE "kind" = 'invite';--> statement-breakpoint
-- Name each existing family after its most common surname.
UPDATE "trees" SET "surname" = (
  SELECT "surname" FROM "people" WHERE "people"."tree_id" = "trees"."id" AND "surname" <> '' GROUP BY "surname" ORDER BY count(*) DESC LIMIT 1
) WHERE "surname" IS NULL;
