"use server";

import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { parseLook, writeLook } from "@/lib/look";
import { requireAccount } from "@/server/auth";

/** Saves the background someone picked. It is theirs alone: relatives keep their own. */
export async function saveLook(value: string): Promise<{ error?: string }> {
  const user = await requireAccount();
  const look = parseLook(value);
  if (!look) return { error: "That background doesn’t exist." };
  await db.update(schema.users).set({ look: writeLook(look) }).where(eq(schema.users.id, user.id));
  return {};
}
