import { requireUser } from "@/server/auth";
import { exportBoard } from "@/server/board";
import { loadExport, loadMediaIndex } from "@/server/export";
import { getTree } from "@/server/tree";

/** Full JSON backup of every table for this tree (photos themselves live in the upload folder). */
export async function GET() {
  let me;
  try {
    me = await requireUser("viewer");
  } catch {
    return new Response("Not signed in", { status: 401 });
  }
  const tree = await getTree();
  const { raw } = await loadExport(tree.id);
  const mediaIndex = await loadMediaIndex(tree.id);
  const messageBoard = await exportBoard(me);
  const body = JSON.stringify({ format: "family-tree-backup", version: 1, exportedAt: new Date().toISOString(), tree, ...raw, ...mediaIndex, messageBoard }, null, 2);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="family-tree-backup-${day}.json"`,
    },
  });
}
