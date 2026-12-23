"use client";
/* eslint-disable @next/next/no-img-element */

import { ViewTransition, useSyncExternalStore } from "react";
import { Avatar } from "@/components/Avatar";
import { opening } from "@/lib/opening";
import { tintFor } from "@/lib/tint";

/** The top of a profile: the portrait, with its own colours glowing softly behind. */
export function ProfileHead({ id, name, photoUrl, above, children }: { id: string; name: string; photoUrl: string | null; above?: React.ReactNode; children?: React.ReactNode }) {
  const [light, deep] = tintFor(name);
  return (
    <header className="relative isolate -mt-16 pt-16">
      <div aria-hidden="true" className="absolute inset-0 -bottom-24 -z-10 overflow-hidden [mask-image:linear-gradient(black,transparent)]">
        {photoUrl ? (
          <img src={photoUrl} alt="" className="h-full w-full scale-125 object-cover opacity-40 blur-3xl saturate-150" />
        ) : (
          <div className="h-full w-full opacity-35" style={{ background: `radial-gradient(70% 100% at 50% 0%, ${light}, ${deep}00)` }} />
        )}
      </div>
      <div className="mx-auto flex max-w-4xl flex-col items-center px-4 pt-8 text-center md:pt-14">
        <ViewTransition name={`face-${id}`} share="morph" default="none">
          <span className="rounded-full shadow-[0_18px_50px_rgb(0_0_0/0.22)]">
            <Avatar name={name} photoUrl={photoUrl} size={148} />
          </span>
        </ViewTransition>
        <div className="mt-6 min-h-6 text-[17px] font-medium text-ink-2">{above}</div>
        <h1 className="mt-1 text-[40px] leading-[1.04] font-semibold tracking-[-0.03em] text-balance break-words md:text-[60px]">{name}</h1>
        {children}
      </div>
    </header>
  );
}

const never = () => () => {};

/** While a profile loads: the person who was tapped, already in place, or a plain outline on a fresh visit. */
export function ProfileLoading() {
  const who = useSyncExternalStore(never, opening.get, () => null);
  return (
    <div role="status" aria-label="Loading">
      {who ? (
        <ProfileHead id={who.id} name={who.name} photoUrl={who.photoUrl} />
      ) : (
        <div className="flex flex-col items-center gap-6 pt-14 [animation:shimmer_1.6s_ease-in-out_infinite]">
          <span className="h-37 w-37 rounded-full bg-fill" />
          <span className="h-12 w-72 rounded-full bg-fill" />
        </div>
      )}
      <div className="mx-auto mt-14 h-64 max-w-6xl px-4 [animation:shimmer_1.6s_ease-in-out_infinite] md:px-8">
        <div className="h-full rounded-[22px] bg-fill" />
      </div>
    </div>
  );
}
