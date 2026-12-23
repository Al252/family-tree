CREATE TABLE "privacy_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"about" text NOT NULL,
	"person_name" text NOT NULL,
	"family_name" text,
	"details" text,
	"requester_name" text NOT NULL,
	"requester_email" text NOT NULL,
	"status" text NOT NULL,
	"token_hash" text,
	"confirmed_at" timestamp with time zone,
	"asked_tree_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"reminded_at" timestamp with time zone,
	"reply" text,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "privacy_requests_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE INDEX "privacy_requests_status_idx" ON "privacy_requests" USING btree ("status");