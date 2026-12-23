"use client";

import Link from "next/link";
import { ViewTransition } from "react";
import { Avatar } from "@/components/Avatar";
import { opening } from "@/lib/opening";

/** A relative in a list. Their portrait travels to the top of their profile when it opens. */
export function PersonLink({ person: p, note }: { person: { id: string; name: string; label: string; photoUrl: string | null }; note?: string | null }) {
  return (
    <Link href={`/people/${p.id}`} onClick={() => opening.set(p)} className="press flex items-center gap-3 rounded-2xl p-2 hover:bg-ink/5">
      <ViewTransition name={`face-${p.id}`} share="morph" default="none">
        <span className="rounded-full">
          <Avatar name={p.name} photoUrl={p.photoUrl} size={46} />
        </span>
      </ViewTransition>
      <span className="min-w-0">
        <span className="block truncate font-medium">{p.name}</span>
        <span className="block truncate text-sm text-muted">{[note, p.label].filter(Boolean).join(" · ")}</span>
      </span>
    </Link>
  );
}
