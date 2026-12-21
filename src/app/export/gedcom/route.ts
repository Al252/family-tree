import { writeGedcom } from "@/lib/gedcom";
import { requireUser } from "@/server/auth";
import { loadExport } from "@/server/export";
import { getTree } from "@/server/tree";

export async function GET() {
  try {
    await requireUser("viewer");
  } catch {
    return new Response("Not signed in", { status: 401 });
  }
  const tree = await getTree();
  const { exportPeople, exportFamilies } = await loadExport(tree.id);
  const text = writeGedcom(exportPeople, exportFamilies, { treeName: tree.name });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="family-tree-${day}.ged"`,
    },
  });
}
