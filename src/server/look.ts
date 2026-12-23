import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DEFAULT_LOOK, parseLook, writeLook } from "@/lib/look";

/** The background this person picked, or the usual one. A backdrop is never worth an error page, so if it can't be read they get the usual one. */
export async function savedLook(userId: string): Promise<string> {
  try {
    const [row] = await db.select({ look: schema.users.look }).from(schema.users).where(eq(schema.users.id, userId));
    return writeLook(parseLook(row?.look) ?? DEFAULT_LOOK);
  } catch (e) {
    console.error("Could not read the background", e);
    return writeLook(DEFAULT_LOOK);
  }
}
