"use client";

import { useSyncExternalStore } from "react";
import { whenLabel } from "@/lib/board";

const minute = () => Math.floor(Date.now() / 60_000);
const everyMinute = (tick: () => void) => {
  const t = setInterval(tick, 15_000);
  return () => clearInterval(t);
};

/** When something was written, in the reader's own time zone. The server can't know that, so it sends only the day. */
export function When({ at }: { at: string }) {
  const now = useSyncExternalStore(everyMinute, minute, () => null);
  const d = new Date(at);
  return (
    <time dateTime={at} suppressHydrationWarning>
      {now === null ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : whenLabel(d, new Date())}
    </time>
  );
}
