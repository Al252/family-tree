"use server";

import { requireUser } from "@/server/auth";
import { getTree, loadGraph } from "@/server/tree";

/** The family's people and links, for searching as you type. */
export async function searchData() {
  const me = await requireUser("viewer");
  const tree = await getTree();
  const { people, families } = await loadGraph(tree.id);
  return { people, families, meId: me.personId };
}
