"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireUser } from "@/server/auth";
import { isFamilyHead } from "@/server/governance";

export interface SettingsState {
  error?: string;
  ok?: string;
}

/** The family's name, surname and place of origin. Owners and family heads can change them. */
export async function updateFamily(_prev: SettingsState, fd: FormData): Promise<SettingsState> {
  const me = await requireUser();
  if (!(await isFamilyHead(me, me.treeId))) return { error: "Only the family’s owners and heads can change this." };
  const name = String(fd.get("name") ?? "").trim().slice(0, 100);
  const surname = String(fd.get("surname") ?? "").trim().slice(0, 60) || null;
  const origin = String(fd.get("origin") ?? "").trim().slice(0, 120) || null;
  if (!name) return { error: "Give the family a name." };
  await db.update(schema.trees).set({ name, surname, origin, updatedAt: new Date() }).where(eq(schema.trees.id, me.treeId));
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
