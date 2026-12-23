import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { poolConfig } from "../src/db/connection";

async function main() {
  // Stop the deployment (the live site stays as it was) rather than publish one where sign-ins could be forged.
  if (process.env.VERCEL_ENV === "production" && [undefined, "", "change-me-to-a-long-random-string"].includes(process.env.SESSION_SECRET)) {
    throw new Error("Set SESSION_SECRET to a long random string in the Vercel project settings, then redeploy.");
  }
  const url = process.env.DATABASE_URL;
  if (!url) {
    if (process.env.VERCEL) throw new Error("DATABASE_URL is not set in the Vercel project settings.");
    console.log("DATABASE_URL is not set; skipping migrations.");
    return;
  }
  // Preview builds of unmerged branches may share the live site's database, so they must not change it.
  if (process.env.VERCEL_ENV === "preview" && process.env.MIGRATE_PREVIEWS !== "1") {
    console.log("Preview build; skipping migrations. Set MIGRATE_PREVIEWS=1 for Preview if it has its own database.");
    return;
  }
  const pool = new Pool({ ...poolConfig(url), max: 1 });
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  await pool.end();
  console.log("Migrations applied");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
