"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireUser } from "@/server/auth";
import { getTree } from "@/server/tree";

export async function renameTree(fd: FormData) {
  await requireUser();
  const name = String(fd.get("name") ?? "").trim();
  if (!name) return;
  const tree = await getTree();
  await db.update(schema.trees).set({ name, updatedAt: new Date() }).where(eq(schema.trees.id, tree.id));
  revalidatePath("/", "layout");
}
