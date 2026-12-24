"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { boardSeen } from "@/app/actions/board";
import { Empty } from "@/components/PageHeader";
import type { BoardPost } from "@/server/board";
import { Composer } from "./Composer";
import { PostCard } from "./PostCard";

const REFRESH_SECONDS = 60;

/** The board itself, or (with `single`) one conversation from it. */
export function Board({ treeId, meName, posts, canModerate, single = false }: { treeId: string; meName: string; posts: BoardPost[]; canModerate: boolean; single?: boolean }) {
  // Anything not there when the page opened arrives with a small movement.
  const [first] = useState(() => new Set(posts.map((p) => p.id)));
  // Notices are marked read as soon as they're on screen, but "New" stays until the reader leaves.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const unseen = posts.filter((p) => p.fresh).map((p) => p.id);
  if (unseen.some((id) => !fresh.has(id))) setFresh(new Set([...fresh, ...unseen]));
  const unseenKey = unseen.join();
  useEffect(() => {
    if (unseenKey && !document.hidden) boardSeen(unseenKey.split(",")).catch(() => {});
  }, [unseenKey]);
  useKeepCurrent();

  return (
    <div className="flex flex-col gap-5">
      {!single && <Composer treeId={treeId} meName={meName} />}
      {posts.map((p) => (
        <PostCard key={p.id} post={p} treeId={treeId} canModerate={canModerate} fresh={fresh.has(p.id)} arrived={!first.has(p.id)} single={single} />
      ))}
      {!posts.length && !single && (
        <Empty title="Nothing here yet">Say hello, share some news, or ask who remembers that summer house. Everyone in the family will see it.</Empty>
      )}
      {!posts.length && single && (
        <Empty title="This message was deleted">
          <Link href="/board" className="link">
            Go to the message board
          </Link>
        </Empty>
      )}
    </div>
  );
}

/** Pick up what others write: on coming back to the page, and every minute while it's on screen. */
function useKeepCurrent() {
  const router = useRouter();
  useEffect(() => {
    const check = () => {
      if (!document.hidden) router.refresh();
    };
    const t = setInterval(check, REFRESH_SECONDS * 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);
}
