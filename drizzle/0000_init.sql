CREATE TYPE "public"."child_relation" AS ENUM('biological', 'adopted', 'step', 'foster');--> statement-breakpoint
CREATE TYPE "public"."date_qualifier" AS ENUM('exact', 'about', 'before', 'after', 'between');--> statement-breakpoint
CREATE TYPE "public"."family_type" AS ENUM('married', 'partners', 'divorced', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."sex" AS ENUM('male', 'female', 'unknown');--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tree_id" uuid NOT NULL,
	"person_id" uuid,
	"family_id" uuid,
	"type" text NOT NULL,
	"date_text" text,
	"date_start" date,
	"date_end" date,
	"date_qualifier" date_qualifier,
	"place" text,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "families" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tree_id" uuid NOT NULL,
	"partner1_id" uuid,
	"partner2_id" uuid,
	"type" "family_type" DEFAULT 'unknown' NOT NULL,
	"gedcom_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "family_children" (
	"family_id" uuid NOT NULL,
	"child_id" uuid NOT NULL,
	"relation" "child_relation" DEFAULT 'biological' NOT NULL,
	"birth_order" integer,
	CONSTRAINT "family_children_family_id_child_id_pk" PRIMARY KEY("family_id","child_id")
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tree_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"thumb_key" text,
	"mime_type" text NOT NULL,
	"file_name" text,
	"caption" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_people" (
	"media_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	CONSTRAINT "media_people_media_id_person_id_pk" PRIMARY KEY("media_id","person_id")
);
--> statement-breakpoint
CREATE TABLE "people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tree_id" uuid NOT NULL,
	"given_name" text DEFAULT '' NOT NULL,
	"surname" text DEFAULT '' NOT NULL,
	"birth_surname" text,
	"nickname" text,
	"sex" "sex" DEFAULT 'unknown' NOT NULL,
	"is_living" boolean,
	"notes" text,
	"profile_media_id" uuid,
	"gedcom_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_tree_id_trees_id_fk" FOREIGN KEY ("tree_id") REFERENCES "public"."trees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "families" ADD CONSTRAINT "families_tree_id_trees_id_fk" FOREIGN KEY ("tree_id") REFERENCES "public"."trees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "families" ADD CONSTRAINT "families_partner1_id_people_id_fk" FOREIGN KEY ("partner1_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "families" ADD CONSTRAINT "families_partner2_id_people_id_fk" FOREIGN KEY ("partner2_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_children" ADD CONSTRAINT "family_children_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_children" ADD CONSTRAINT "family_children_child_id_people_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_tree_id_trees_id_fk" FOREIGN KEY ("tree_id") REFERENCES "public"."trees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_people" ADD CONSTRAINT "media_people_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_people" ADD CONSTRAINT "media_people_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_tree_id_trees_id_fk" FOREIGN KEY ("tree_id") REFERENCES "public"."trees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_person_idx" ON "events" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "events_family_idx" ON "events" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "families_tree_idx" ON "families" USING btree ("tree_id");--> statement-breakpoint
CREATE INDEX "families_p1_idx" ON "families" USING btree ("partner1_id");--> statement-breakpoint
CREATE INDEX "families_p2_idx" ON "families" USING btree ("partner2_id");--> statement-breakpoint
CREATE INDEX "fc_child_idx" ON "family_children" USING btree ("child_id");--> statement-breakpoint
CREATE INDEX "media_tree_idx" ON "media" USING btree ("tree_id");--> statement-breakpoint
CREATE INDEX "mp_person_idx" ON "media_people" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "people_tree_idx" ON "people" USING btree ("tree_id");