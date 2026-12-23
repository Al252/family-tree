import Link from "next/link";
import { Suspense } from "react";
import { Empty, Loading, Page, PageHeader } from "@/components/PageHeader";
import { PhotoGrid } from "@/components/photos/PhotoGrid";
import { getTree, listMedia, mediaUrl } from "@/server/tree";

export const metadata = { title: "Photos" };

async function Gallery() {
  const tree = await getTree();
  const items = await listMedia(tree.id);
  if (!items.length)
    return (
      <Empty title="No photos yet">
        Open{" "}
        <Link className="link" href="/people">
          someone’s profile
        </Link>{" "}
        and use “Add photos or documents”.
      </Empty>
    );
  return (
    <PhotoGrid
      className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:gap-x-5 md:gap-y-8 lg:grid-cols-4"
      photos={items.map((m) => ({
        id: m.id,
        thumb: mediaUrl(m.id),
        full: mediaUrl(m.id, "full"),
        alt: m.people.map((p) => p.name).join(", "),
        isImage: m.mimeType.startsWith("image/"),
        fileName: m.fileName,
        caption: m.caption,
        footer: (
          <p className="mt-0.5 text-sm text-muted">
            {m.people.map((p, i) => (
              <span key={p.id}>
                {i > 0 && ", "}
                <Link className="hover:text-accent hover:underline" href={`/people/${p.id}`}>
                  {p.name}
                </Link>
              </span>
            ))}
          </p>
        ),
      }))}
    />
  );
}

export default function PhotosPage() {
  return (
    <Page wide>
      <PageHeader title="Photos" />
      <Suspense fallback={<Loading />}>
        <Gallery />
      </Suspense>
    </Page>
  );
}
