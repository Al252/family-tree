"use client";

import { useSyncExternalStore } from "react";
import type { Look } from "./look";

/** The look on screen now. It changes the moment something is picked; saving follows behind. */
let now: { userId: string; saved: string; look: Look } | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

export const lookStore = {
  /** Takes what the server sent, unless that is only an older copy of what this person has changed since. */
  adopt(userId: string, saved: string, look: Look) {
    if (now?.userId === userId && now.saved === saved) return;
    now = { userId, saved, look };
    tell();
  },
  set(look: Look) {
    if (!now) return;
    now = { ...now, look };
    tell();
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Null until this browser knows whose look to show. */
export const useLook = () => useSyncExternalStore(subscribe, () => now, () => null);
