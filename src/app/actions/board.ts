"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { deleteMessage, editMessage, markSeen, pinMessage, setHeart, writeMessage } from "@/server/board";

export interface BoardResult {
  error?: string;
}

/** Reading and writing on the board is for every member, viewers included. */
async function run(task: (me: Awaited<ReturnType<typeof requireUser>>) => Promise<unknown>): Promise<BoardResult> {
  try {
    await task(await requireUser("viewer"));
  } catch (e) {
    // A failed query's own message would show the query, so only messages written for people are passed on.
    const known = e instanceof Error && !("cause" in e && e.cause) && !("code" in e);
    if (!known) console.error("Message board:", e);
    return { error: known ? e.message : "Something went wrong. Try again." };
  }
  revalidatePath("/", "layout");
  return {};
}

/** `treeId` is the family whose board was on screen: they may have switched to another one in a different tab since. */
export async function postMessage(treeId: string, parentId: string | null, body: string) {
  return run(async (me) => {
    if (me.treeId !== treeId) throw new Error("You’ve switched to another family since opening this page. Reload it first, so this goes to the right one.");
    await writeMessage(me, String(body), parentId);
  });
}

export async function saveMessage(id: string, body: string) {
  return run((me) => editMessage(me, id, String(body)));
}

export async function removeMessage(id: string) {
  return run((me) => deleteMessage(me, id));
}

export async function pinPost(id: string, pinned: boolean) {
  return run((me) => pinMessage(me, id, pinned === true));
}

export async function heartMessage(id: string, on: boolean) {
  return run((me) => setHeart(me, id, on === true));
}

/** Called once posts with unread notices are on screen, so the bell stops counting them. */
export async function boardSeen(postIds: string[]) {
  const me = await requireUser("viewer");
  if (await markSeen(me, postIds.map(String))) revalidatePath("/", "layout");
}
