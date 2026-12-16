import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, authEnabled, verifySessionToken } from "@/lib/session";

/** Every server action calls this: actions can be invoked by direct POST, so the proxy alone is not enough. */
export async function requireUser() {
  if (!authEnabled()) return;
  const store = await cookies();
  if (!(await verifySessionToken(store.get(SESSION_COOKIE)?.value))) {
    throw new Error("Not signed in");
  }
}
