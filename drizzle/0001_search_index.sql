CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "people_name_trgm_idx" ON "people" USING gin ((coalesce("given_name", '') || ' ' || coalesce("surname", '') || ' ' || coalesce("birth_surname", '') || ' ' || coalesce("nickname", '')) gin_trgm_ops);
