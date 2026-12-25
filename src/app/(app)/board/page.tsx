import Link from "next/link";
import { Suspense } from "react";
import { Board } from "@/components/board/Board";
import { Loading, Page, PageHeader } from "@/components/PageHeader";
import { requirePageUser } from "@/server/auth";
import { loadBoard, PAGE } from "@/server/board";
import { settleDueSuccessions } from "@/server/succession";
import { getTree } from "@/server/tree";

export const metadata = { title: "Message board" };

async function Content({ searchParams }: { searchParams: PageProps<"/board">["searchParams"] }) {
  const me = await requirePageUser();
  const show = Number((await searchParams).show) || PAGE;
  await settleDueSuccessions(me.treeId); // who leads decides who sees what
  const { posts, more, targets } = await loadBoard(me, show);
  return (
    <>
      {/* Keyed by family, so nothing half-written or already seen carries over when they switch. */}
      <Board key={me.treeId} treeId={me.treeId} meName={me.name} posts={posts} targets={targets} linked={!!me.personId} />
      {more && (
        <p className="mt-6 text-center">
          <Link href={`/board?show=${posts.length + PAGE}`} scroll={false} className="btn-secondary">
            Show older messages
          </Link>
        </p>
      )}
    </>
  );
}

async function FamilyName() {
  return <>{(await getTree()).name}</>;
}

export default function BoardPage(props: PageProps<"/board">) {
  return (
    <Page>
      <PageHeader title="Message board">
        <Suspense fallback={<>&nbsp;</>}>
          <FamilyName />
        </Suspense>
      </PageHeader>
      <Suspense fallback={<Loading />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </Page>
  );
}
