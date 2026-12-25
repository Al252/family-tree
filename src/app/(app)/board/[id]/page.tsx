import Link from "next/link";
import { Suspense } from "react";
import { Board } from "@/components/board/Board";
import { ChevronIcon } from "@/components/icons";
import { Loading, Page } from "@/components/PageHeader";
import { requirePageUser } from "@/server/auth";
import { loadPost } from "@/server/board";

export const metadata = { title: "Message" };

async function Content({ params }: { params: PageProps<"/board/[id]">["params"] }) {
  const me = await requirePageUser();
  const { id } = await params;
  const found = await loadPost(me, id);
  return <Board key={`${me.treeId}/${id}`} single treeId={me.treeId} meName={me.name} posts={found ? [found.post] : []} canModerate={!!found?.canModerate} />;
}

/** One conversation in full, which is where notices lead. */
export default function BoardPostPage(props: PageProps<"/board/[id]">) {
  return (
    <Page>
      <Link href="/board" className="press -ml-2 mt-6 mb-5 inline-flex h-11 items-center gap-1 rounded-full pr-4 pl-2 font-medium text-accent hover:bg-ink/6 md:mt-10">
        <ChevronIcon size={20} className="rotate-180" /> Message board
      </Link>
      <Suspense fallback={<Loading />}>
        <Content params={props.params} />
      </Suspense>
    </Page>
  );
}
