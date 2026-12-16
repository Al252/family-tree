import type { PoolConfig } from "pg";

/**
 * Pool settings from DATABASE_URL.
 * Supabase requires TLS, and its pooler presents a certificate signed by Supabase's own CA,
 * so for Supabase hosts we encrypt without verifying the chain (Supabase's own guidance for Node clients).
 * Set DATABASE_SSL=verify to require full verification instead, or DATABASE_SSL=off for a local database.
 */
export function poolConfig(connectionString: string): PoolConfig {
  const url = new URL(connectionString);
  const mode = process.env.DATABASE_SSL;
  const isSupabase = /supabase\.(co|com)$/.test(url.hostname);
  url.searchParams.delete("sslmode");
  let ssl: PoolConfig["ssl"] = undefined;
  if (mode === "verify") ssl = { rejectUnauthorized: true };
  else if (mode === "off") ssl = undefined;
  else if (mode === "no-verify" || isSupabase) ssl = { rejectUnauthorized: false };
  return { connectionString: url.toString(), ssl, max: process.env.VERCEL ? 3 : 10 };
}
