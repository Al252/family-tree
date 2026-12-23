"use client";

import { useEffect } from "react";
import { DEFAULT_LOOK, glowVars, parseLook } from "@/lib/look";
import { lookStore, useLook } from "@/lib/look-store";

/** Slow, soft light behind a page. Decoration only; it stands still for visitors who ask for less motion. */
export function Ambient({ fixed = false, style }: { fixed?: boolean; style?: React.CSSProperties }) {
  return (
    <div aria-hidden="true" style={style} className={`ambient ${fixed ? "fixed" : "absolute"} pointer-events-none inset-0 -z-10 overflow-hidden`}>
      <i />
    </div>
  );
}

/** The same light in the colours this person picked, changing as they pick. */
export function OwnAmbient({ userId, saved }: { userId: string; saved: string }) {
  const live = useLook();
  const fromServer = parseLook(saved) ?? DEFAULT_LOOK;
  useEffect(() => lookStore.adopt(userId, saved, parseLook(saved) ?? DEFAULT_LOOK), [userId, saved]);
  const { colour } = live?.userId === userId ? live.look : fromServer;
  return <Ambient fixed style={glowVars(colour)} />;
}
