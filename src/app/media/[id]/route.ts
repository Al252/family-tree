import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/server/auth";
import { readStored } from "@/server/storage";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  let treeId: string;
  try {
    treeId = (await requireUser("viewer")).treeId;
  } catch {
    return new Response("Not signed in", { status: 401 });
  }
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  // Only this family's photos.
  const [m] = await db.select().from(schema.media).where(and(eq(schema.media.id, id), eq(schema.media.treeId, treeId)));
  if (!m) return new Response("Not found", { status: 404 });
  const thumb = new URL(request.url).searchParams.get("size") === "thumb" && m.thumbKey;
  try {
    const body = await readStored(thumb ? m.thumbKey! : m.storageKey);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": thumb ? "image/webp" : m.mimeType,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        ...(m.mimeType === "application/pdf" ? { "Content-Disposition": `inline; filename="${(m.fileName ?? "document.pdf").replace(/"/g, "")}"` } : {}),
      },
    });
  } catch {
    return new Response("File missing", { status: 404 });
  }
}
