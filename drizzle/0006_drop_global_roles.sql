ALTER TABLE "users" DROP CONSTRAINT "users_person_id_unique";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_person_id_people_id_fk";
--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "role";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "person_id";