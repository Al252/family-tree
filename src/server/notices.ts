import "server-only";
import { after } from "next/server";
import { and, asc, eq, gt, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { emailEnabled, trySendEmail } from "@/server/email";
import { membership } from "@/server/members";

/**
 * Notices: always in the in-app inbox, and by email to people who confirmed their address.
 *
 * Important notices (a change of head, which has deadlines) are emailed at once, to everyone concerned.
 * Everyday ones respect the person's setting and are bundled: the first goes out straight away, and any
 * more within the hour wait for the next email or the daily run. Ones already read in the app are not sent.
 */

const { notifications, users } = schema;
const BUNDLE_MINUTES = 60;
const MAX_ATTEMPTS = 5;
/** Older notices are no longer news, for example after email was down for days. */
const MAX_AGE_DAYS = 3;
const ago = (ms: number) => new Date(Date.now() - ms);

/** Run after the response, so nobody waits on the mail server. */
export function afterResponse(task: () => Promise<unknown>) {
  after(() => task().catch((e) => console.error("Background task failed:", e)));
}

export async function notify(
  treeId: string | null,
  userIds: (string | null | undefined)[],
  text: string,
  href?: string,
  opts: { important?: boolean } = {},
) {
  const ids = [...new Set(userIds.filter((x): x is string => !!x))];
  if (!ids.length) return;
  const email = emailEnabled();
  await db.insert(notifications).values(ids.map((userId) => ({ userId, treeId, text, href: href ?? null, important: !!opts.important, emailPending: email })));
  if (email) afterResponse(() => deliverNotices(ids));
}

export async function deliverNotices(userIds: string[]) {
  for (const id of userIds) await deliverTo(id);
}

const waiting = (userId: string) =>
  and(
    eq(notifications.userId, userId),
    eq(notifications.emailPending, true),
    isNull(notifications.readAt),
    gt(notifications.createdAt, ago(MAX_AGE_DAYS * 24 * 60 * 60_000)),
  );

async function deliverTo(userId: string) {
  const claimed = await db.transaction(async (tx) => {
    // The row lock makes two deliveries at once take turns, so a notice is never emailed twice.
    const [u] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!u?.emailVerifiedAt) return null;
    const bundling = !!u.lastNoticeEmailAt && u.lastNoticeEmailAt > ago(BUNDLE_MINUTES * 60_000);
    const onlyImportant = bundling || !u.emailNotices;
    const rows = await tx
      .update(notifications)
      .set({ emailPending: false, emailAttempts: sql`${notifications.emailAttempts} + 1` })
      .where(and(waiting(userId), onlyImportant ? eq(notifications.important, true) : undefined))
      .returning();
    if (!rows.length) return null;
    if (rows.some((r) => !r.important)) await tx.update(users).set({ lastNoticeEmailAt: new Date() }).where(eq(users.id, userId));
    return { u, rows: rows.sort((a, b) => +a.createdAt - +b.createdAt) };
  });
  if (!claimed) return;
  const { u, rows } = claimed;
  const one = rows.length === 1 ? rows[0] : null;
  const sent = await trySendEmail({
    to: u.email,
    subject: one ? shorten(one.text) : `${rows.length} updates from your family tree`,
    paragraphs: [`Hello ${u.name},`, ...rows.map((r) => (one ? r.text : `• ${r.text}`))],
    action: one ? { label: "Open", path: `/notice/${one.id}` } : { label: "Open your inbox", path: "/inbox" },
    footer: "You get this because you have a Family Tree account. You can turn off everyday emails in Settings; deadlines and account security are always sent.",
  });
  if (sent) return;
  // Leave them for the daily run to try again, a few times at most.
  for (const r of rows) {
    if (r.emailAttempts < MAX_ATTEMPTS) await db.update(notifications).set({ emailPending: true }).where(eq(notifications.id, r.id));
  }
}

function shorten(text: string) {
  return text.length <= 90 ? text : `${text.slice(0, 87).trimEnd()}…`;
}

/** The daily run: anything bundled or that failed to send. */
export async function deliverWaiting() {
  const rows = await db
    .selectDistinct({ id: users.id })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(
      and(
        eq(notifications.emailPending, true),
        isNull(notifications.readAt),
        isNotNull(users.emailVerifiedAt),
        gt(notifications.createdAt, ago(MAX_AGE_DAYS * 24 * 60 * 60_000)),
        or(eq(notifications.important, true), eq(users.emailNotices, true)),
        or(eq(notifications.important, true), isNull(users.lastNoticeEmailAt), lt(users.lastNoticeEmailAt, ago(BUNDLE_MINUTES * 60_000))),
      ),
    )
    .orderBy(asc(users.id));
  await deliverNotices(rows.map((r) => r.id));
}

/** Mark a notice read, switch to the family it is about, and say which page to show. */
export async function openNotice(userId: string, id: string): Promise<string> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return "/inbox";
  const [n] = await db.select().from(notifications).where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
  if (!n) return "/inbox";
  if (!n.readAt) await db.update(notifications).set({ readAt: new Date() }).where(eq(notifications.id, n.id));
  if (n.treeId) {
    const m = await membership(n.treeId, userId);
    if (m?.status !== "active") return "/inbox"; // no longer in that family
    await db.update(users).set({ currentTreeId: n.treeId }).where(eq(users.id, userId));
  }
  return n.href?.startsWith("/") && !n.href.startsWith("//") ? n.href : "/inbox";
}
