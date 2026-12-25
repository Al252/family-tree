CREATE TYPE "public"."board_audience" AS ENUM('family', 'branch', 'heads');--> statement-breakpoint
CREATE TABLE "board_reports" (
	"message_id" uuid NOT NULL,
	"reporter_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "board_reports_message_id_reporter_id_pk" PRIMARY KEY("message_id","reporter_id")
);
--> statement-breakpoint
ALTER TABLE "board_posts" ADD COLUMN "audience" "board_audience" DEFAULT 'family' NOT NULL;--> statement-breakpoint
ALTER TABLE "board_posts" ADD COLUMN "branch_id" uuid;--> statement-breakpoint
ALTER TABLE "board_posts" ADD COLUMN "announcement" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "board_reports" ADD CONSTRAINT "board_reports_message_id_board_posts_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."board_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_reports" ADD CONSTRAINT "board_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_posts" ADD CONSTRAINT "board_posts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE set null ON UPDATE no action;