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
} from "drizzle-orm/pg-core";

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

export const trees = pgTable("trees", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  ...timestamps,
});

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
