import "server-only";
import { lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { deleteQueuedFiles } from "@/server/account-deletion";
import { purgeLimits } from "@/server/limits";
import { deliverWaiting } from "@/server/notices";
import { tidyPrivacyRequests } from "@/server/privacy-requests";
import { remindDeadlines, settleDueSuccessions, treesWithOpenSuccessions } from "@/server/succession";

/** Once a day: move on changes of head whose time is up, remind people about deadlines, send waiting emails, tidy up. */
export async function runDaily() {
  const failed: string[] = [];
  // One failing step (or family) must not stop the others.
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      failed.push(name);
      console.error(`Daily run, ${name}:`, e);
    }
  };
  const treeIds = await treesWithOpenSuccessions();
  for (const id of treeIds) {
    await step("successions", async () => {
      await settleDueSuccessions(id);
      await remindDeadlines(id);
    });
  }
  await step("emails", deliverWaiting);
  await step("files", () => deleteQueuedFiles());
  await step("privacy requests", tidyPrivacyRequests);
  await step("limits", purgeLimits);
  await step("links", () => db.delete(schema.accountTokens).where(lt(schema.accountTokens.expiresAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))));
  return { families: treeIds.length, failed };
}
