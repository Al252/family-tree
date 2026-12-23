/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { Suspense } from "react";
import { EmptyNest, HoppingBird, PageHero } from "@/components/PageHero";
import { getTree, listMedia, mediaUrl } from "@/server/tree";

export const metadata = { title: "Photos" };

async function Gallery() {
  const tree = await getTree();
  const items = await listMedia(tree.id);
  if (!items.length)
    return (
      <EmptyNest bird="Shutter the magpie" title="No photos yet">
        Open{" "}
        <Link className="link" href="/people">
          someone’s profile
        </Link>{" "}
        and use “Add photos or documents”. Their photo takes their bird’s place on the tree.
      </EmptyNest>
    );
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-6 pt-4 sm:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
      {items.map((m, i) => (
        <li
          key={m.id}
          className={`rounded-xl bg-white p-2.5 pb-1 shadow-[0_4px_18px_rgba(20,50,40,0.2)] transition-transform duration-300 ease-spring hover:z-10 hover:scale-105 hover:rotate-0 md:p-3 ${["-rotate-2", "rotate-1", "-rotate-1", "rotate-2"][(i * 3) % 4]}`}
        >
          <a href={mediaUrl(m.id, "full")} target="_blank" rel="noreferrer" className="block bg-ground">
            {m.mimeType.startsWith("image/") ? (
              <img
                src={mediaUrl(m.id)}
                alt={m.caption ?? m.people.map((p) => p.name).join(", ")}
                className="aspect-square w-full object-cover"
              />
            ) : (
              <span className="flex aspect-square items-center justify-center p-3 text-center text-sm text-ink-2">
                {m.fileName ?? "Document"}
              </span>
            )}
          </a>
          <div className="px-1 py-3 text-[15px]">
            {m.caption && <p className="font-bold">{m.caption}</p>}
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
    <main>
      <PageHero title="Photos and documents" field="coral" birds={["Shutter the magpie", "Granny Swift", "Mr Finch"]} wide />
      <div className="mx-auto w-full max-w-6xl px-4 pt-2 pb-10 md:px-8">
        <Suspense fallback={<HoppingBird />}>
          <Gallery />
        </Suspense>
      </div>
    </main>
  );
}
