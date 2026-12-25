import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  timestamp,
  date,
  integer,
  primaryKey,
  index,
  jsonb,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const sexEnum = pgEnum("sex", ["male", "female", "unknown"]);
export const familyTypeEnum = pgEnum("family_type", [
  "married",
  "partners",
  "divorced",
  "unknown",
]);
export const childRelationEnum = pgEnum("child_relation", [
  "biological",
  "adopted",
  "step",
  "foster",
]);
export const dateQualifierEnum = pgEnum("date_qualifier", [
  "exact",
  "about",
  "before",
  "after",
  "between",
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

/** One family. Each family's tree is private to its members; outsiders only see its surname, origin and heads. */
export const trees = pgTable(
  "trees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** The family surname, used to match new members to existing families. */
    surname: text("surname"),
    /** Place the family comes from, to tell apart families with the same surname. */
    origin: text("origin"),
    ...timestamps,
  },
  (t) => [index("trees_surname_idx").on(sql`lower(${t.surname})`)],
);

export const people = pgTable(
  "people",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    treeId: uuid("tree_id")
      .notNull()
      .references(() => trees.id, { onDelete: "cascade" }),
    givenName: text("given_name").notNull().default(""),
    surname: text("surname").notNull().default(""),
    birthSurname: text("birth_surname"),
    nickname: text("nickname"),
    sex: sexEnum("sex").notNull().default("unknown"),
    isLiving: boolean("is_living"),
    /** Who they are, in their own words or a relative's. Edited on the profile, apart from the notes. */
    about: text("about"),
    notes: text("notes"),
    profileMediaId: uuid("profile_media_id"),
    gedcomId: text("gedcom_id"),
    ...timestamps,
  },
  (t) => [index("people_tree_idx").on(t.treeId)],
);

export const families = pgTable(
  "families",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    treeId: uuid("tree_id")
      .notNull()
      .references(() => trees.id, { onDelete: "cascade" }),
    partner1Id: uuid("partner1_id").references(() => people.id, { onDelete: "set null" }),
    partner2Id: uuid("partner2_id").references(() => people.id, { onDelete: "set null" }),
    type: familyTypeEnum("type").notNull().default("unknown"),
    gedcomId: text("gedcom_id"),
    ...timestamps,
  },
  (t) => [
    index("families_tree_idx").on(t.treeId),
    index("families_p1_idx").on(t.partner1Id),
    index("families_p2_idx").on(t.partner2Id),
  ],
);

export const familyChildren = pgTable(
  "family_children",
  {
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id, { onDelete: "cascade" }),
    childId: uuid("child_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    relation: childRelationEnum("relation").notNull().default("biological"),
    birthOrder: integer("birth_order"),
  },
  (t) => [primaryKey({ columns: [t.familyId, t.childId] }), index("fc_child_idx").on(t.childId)],
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    treeId: uuid("tree_id")
      .notNull()
      .references(() => trees.id, { onDelete: "cascade" }),
    personId: uuid("person_id").references(() => people.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").references(() => families.id, { onDelete: "cascade" }),
    /** birth, death, marriage, divorce, residence, burial, or a custom label */
    type: text("type").notNull(),
    dateText: text("date_text"),
    dateStart: date("date_start"),
    dateEnd: date("date_end"),
    dateQualifier: dateQualifierEnum("date_qualifier"),
    place: text("place"),
    description: text("description"),
    ...timestamps,
  },
  (t) => [index("events_person_idx").on(t.personId), index("events_family_idx").on(t.familyId)],
);

export const media = pgTable(
  "media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    treeId: uuid("tree_id")
      .notNull()
      .references(() => trees.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    thumbKey: text("thumb_key"),
    mimeType: text("mime_type").notNull(),
    fileName: text("file_name"),
    caption: text("caption"),
    ...timestamps,
  },
  (t) => [index("media_tree_idx").on(t.treeId)],
);

export const mediaPeople = pgTable(
  "media_people",
  {
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.personId] }), index("mp_person_idx").on(t.personId)],
);

export type Person = typeof people.$inferSelect;
export type Family = typeof families.$inferSelect;
export type FamilyChild = typeof familyChildren.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type Media = typeof media.$inferSelect;

export const userRoleEnum = pgEnum("user_role", ["owner", "editor", "viewer"]);
export const accountTokenKindEnum = pgEnum("account_token_kind", ["invite", "reset", "confirm"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Stored lower-case; unique. */
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  /** When they proved the address is theirs. Null: not yet, so no notices are emailed to it. */
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  /** Everyday notices by email. Account security and change-of-head deadlines are always sent. */
  emailNotices: boolean("email_notices").notNull().default(true),
  /** Everyday notices are bundled: at most one email an hour. */
  lastNoticeEmailAt: timestamp("last_notice_email_at", { withTimezone: true }),
  /** The background they picked, as "pattern.colour" (src/lib/look.ts). Null: the usual one. */
  look: text("look"),
  /** The family this person is looking at (they can belong to several). */
  currentTreeId: uuid("current_tree_id").references((): AnyPgColumn => trees.id, { onDelete: "set null" }),
  /** Bumped to sign the user out everywhere (password change, removal of access). */
  sessionVersion: integer("session_version").notNull().default(1),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
  ...timestamps,
});

export const memberStatusEnum = pgEnum("member_status", ["active", "pending"]);

/** Who belongs to which family, with what access, and which person on that family's tree they are. */
export const treeMembers = pgTable(
  "tree_members",
  {
    treeId: uuid("tree_id")
      .notNull()
      .references(() => trees.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: userRoleEnum("role").notNull().default("editor"),
    /** pending: asked to join, waiting for the family's heads. */
    status: memberStatusEnum("status").notNull().default("active"),
    /** "This is me". */
    personId: uuid("person_id")
      .unique()
      .references(() => people.id, { onDelete: "set null" }),
    /** For a join request: what they told the heads, and the branch they say they belong to. */
    message: text("message"),
    requestedBranchId: uuid("requested_branch_id"),
    decidedBy: uuid("decided_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.treeId, t.userId] }), index("tree_members_user_idx").on(t.userId)],
);

/** One-time links: invitations to join, password resets and email confirmations. Only a hash of the token is kept. */
export const accountTokens = pgTable(
  "account_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    kind: accountTokenKindEnum("kind").notNull(),
    /** Role given to whoever accepts an invite, and the family they join. */
    role: userRoleEnum("role"),
    treeId: uuid("tree_id").references(() => trees.id, { onDelete: "cascade" }),
    /** For links sent by email: the address it went to, so using it proves the address. Null for links shared by hand. */
    email: text("email"),
    /** For resets and confirmations: whose account. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_tokens_user_idx").on(t.userId)],
);

export type User = typeof users.$inferSelect;
export type TreeMember = typeof treeMembers.$inferSelect;
export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type AccountToken = typeof accountTokens.$inferSelect;

/**
 * A branch of the family: a root person, their descendants, and those descendants' partners.
 * Branches nest (a grandparent's branch contains each child's branch). Each has a head and an optional second,
 * who approve edits to people in the branch.
 */
export const branches = pgTable("branches", {
  id: uuid("id").primaryKey().defaultRandom(),
  treeId: uuid("tree_id")
    .notNull()
    .references(() => trees.id, { onDelete: "cascade" }),
  rootPersonId: uuid("root_person_id")
    .notNull()
    .unique()
    .references(() => people.id, { onDelete: "cascade" }),
  headUserId: uuid("head_user_id").references(() => users.id, { onDelete: "set null" }),
  secondUserId: uuid("second_user_id").references(() => users.id, { onDelete: "set null" }),
  ...timestamps,
});

export const changeStatusEnum = pgEnum("change_status", ["pending", "applied", "rejected", "failed", "withdrawn"]);

/**
 * An edit waiting for approval. The payload is replayed when approved.
 * With a branch, that branch's head or second decides; with none (a "this is me" outside any led branch), the family heads do.
 */
export const changeRequests = pgTable(
  "change_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    treeId: uuid("tree_id")
      .notNull()
      .references(() => trees.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "cascade" }),
    personId: uuid("person_id").references(() => people.id, { onDelete: "set null" }),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull(),
    summary: text("summary").notNull(),
    status: changeStatusEnum("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cr_branch_idx").on(t.branchId, t.status), index("cr_person_idx").on(t.personId), index("cr_tree_idx").on(t.treeId, t.status)],
);

export const successionKindEnum = pgEnum("succession_kind", ["claim", "election"]);
export const successionStatusEnum = pgEnum("succession_status", ["voting", "awaiting_heads", "completed", "rejected", "cancelled", "revoked"]);

/**
 * A change of family head. A claim (one candidate) or an election (several, by vote) ends with the result
 * waiting on the current head and second, who can accept or reject it; if neither answers in 3 days, it takes effect.
 */
export const successions = pgTable(
  "successions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    kind: successionKindEnum("kind").notNull(),
    status: successionStatusEnum("status").notNull(),
    startedBy: uuid("started_by").references(() => users.id, { onDelete: "set null" }),
    /** The claimant, or the election's winner once counted. */
    candidateUserId: uuid("candidate_user_id").references(() => users.id, { onDelete: "set null" }),
    votingEndsAt: timestamp("voting_ends_at", { withTimezone: true }),
    objectionEndsAt: timestamp("objection_ends_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    outcome: text("outcome"),
    /** When a change took effect because nobody answered, who led before, and until when they can take it back. */
    previousHeadUserId: uuid("previous_head_user_id").references(() => users.id, { onDelete: "set null" }),
    previousSecondUserId: uuid("previous_second_user_id").references(() => users.id, { onDelete: "set null" }),
    revocableUntil: timestamp("revocable_until", { withTimezone: true }),
    /** The last deadline reminder sent, so each goes out once. */
    reminded: text("reminded"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("succession_branch_idx").on(t.branchId, t.status)],
);

export const successionVotes = pgTable(
  "succession_votes",
  {
    successionId: uuid("succession_id")
      .notNull()
      .references(() => successions.id, { onDelete: "cascade" }),
    voterUserId: uuid("voter_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    candidateUserId: uuid("candidate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.successionId, t.voterUserId] })],
);

/** In-app notifications, also sent by email when email is set up. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The family it is about, so opening it can switch to that family first. */
    treeId: uuid("tree_id").references(() => trees.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    href: text("href"),
    /** Sent by email even if everyday notices are off, and without waiting to be bundled. */
    important: boolean("important").notNull().default(false),
    emailPending: boolean("email_pending").notNull().default(false),
    emailAttempts: integer("email_attempts").notNull().default(0),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.readAt)],
);

/** Who a post is for: the whole family, one branch, or the family's heads. */
export const boardAudienceEnum = pgEnum("board_audience", ["family", "branch", "heads"]);

/**
 * A family’s message board: posts, and replies to them (a reply has a parentId and can’t be replied to itself).
 * Who may read a conversation depends on its post's audience and on who is in that group at the time; see
 * src/server/board.ts. A private chat, if one is added, needs its own tables, because its readers are picked one by one.
 */
export const boardPosts = pgTable(
  "board_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    treeId: uuid("tree_id")
      .notNull()
      .references(() => trees.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => boardPosts.id, { onDelete: "cascade" }),
    /** Null once that account is deleted: what they wrote stays, without their name. */
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    /** On posts only; a reply is for whoever its post is for. */
    audience: boardAudienceEnum("audience").notNull().default("family"),
    /** With audience "branch". Null there means the branch was removed: only those who wrote in it still see it. */
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    announcement: boolean("announcement").notNull().default(false),
    body: text("body").notNull(),
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("board_posts_tree_idx").on(t.treeId, t.createdAt), index("board_posts_parent_idx").on(t.parentId)],
);

/** Who put a heart on a post or reply. */
export const boardHearts = pgTable(
  "board_hearts",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => boardPosts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
);

/** Someone asked for a message to be looked at. While it is open, whoever handles it can read that conversation. */
export const boardReports = pgTable(
  "board_reports",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => boardPosts.id, { onDelete: "cascade" }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.reporterId] })],
);

/** Counters for limiting repeated attempts (sign-ins, sign-ups, emails). Keys are hashed. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

/** Stored files whose records are gone. Kept until storage confirms the delete, so a failed one is retried. */
export const filesToDelete = pgTable("files_to_delete", {
  storageKey: text("storage_key").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Requests about someone's details (take them off a tree, correct them, get a copy), from the public form.
 * They come from people who may have no account, so nothing here points at a tree until whoever runs the site looks.
 */
export const privacyRequests = pgTable(
  "privacy_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** remove, correct, copy or other */
    kind: text("kind").notNull(),
    /** self, child, other or died */
    about: text("about").notNull(),
    personName: text("person_name").notNull(),
    familyName: text("family_name"),
    details: text("details"),
    requesterName: text("requester_name").notNull(),
    requesterEmail: text("requester_email").notNull(),
    /** unconfirmed (waiting for the emailed link), open or closed */
    status: text("status").notNull(),
    tokenHash: text("token_hash").unique(),
    /** When they proved the address is theirs. Null on an open request: email was not set up. */
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    /** Families whose heads have been asked to deal with it. */
    askedTreeIds: uuid("asked_tree_ids").array().notNull().default(sql`'{}'::uuid[]`),
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    reply: text("reply"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("privacy_requests_status_idx").on(t.status)],
);

export type PrivacyRequest = typeof privacyRequests.$inferSelect;
export type Branch = typeof branches.$inferSelect;
export type ChangeRequest = typeof changeRequests.$inferSelect;
export type Succession = typeof successions.$inferSelect;
