/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { Suspense } from "react";
import { getTree, listMedia, mediaUrl } from "@/server/tree";

export const metadata = { title: "Photos" };

async function Gallery() {
  const tree = await getTree();
  const items = await listMedia(tree.id);
  if (!items.length)
    return (
      <div className="card mt-6 p-8 text-center text-muted">
        No photos yet. Open someone’s profile and use “Add photos or documents”.
      </div>
    );
  return (
    <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((m) => (
        <li key={m.id} className="card overflow-hidden">
          <a href={mediaUrl(m.id, "full")} target="_blank" rel="noreferrer" className="block bg-ground">
            {m.mimeType.startsWith("image/") ? (
              <img src={mediaUrl(m.id)} alt={m.caption ?? m.people.map((p) => p.name).join(", ")} className="aspect-square w-full object-cover" />
            ) : (
              <span className="flex aspect-square items-center justify-center p-3 text-center text-sm text-ink-2">{m.fileName ?? "Document"}</span>
            )}
          </a>
          <div className="p-3 text-sm">
            {m.caption && <p className="font-medium">{m.caption}</p>}
            <p className="mt-1 text-muted">
              {m.people.map((p, i) => (
                <span key={p.id}>
                  {i > 0 && ", "}
                  <Link className="link" href={`/people/${p.id}`}>
                    {p.name}
                  </Link>
                </span>
              ))}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function PhotosPage() {
  return (
    <main className="mx-auto w-full max-w-6xl p-4 md:p-8">
      <h1 className="font-display text-2xl font-semibold md:text-[28px]">Photos and documents</h1>
      <Suspense fallback={<p className="mt-6 text-muted">Loading…</p>}>
        <Gallery />
      </Suspense>
    </main>
  );
}
