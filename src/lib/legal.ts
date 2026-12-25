/**
 * Who runs the site, as named in the privacy policy and terms. Only the person running it can supply these.
 * While any is missing, or until `reviewed` is true, the pages say they are drafts.
 */
export const LEGAL: { operator: string | null; country: string | null; contactEmail: string | null; reviewed: boolean; updated: string } = {
  /** Full legal name of the person or company. */
  operator: null,
  /** Country they are based in, which decides the law that applies. */
  country: null,
  /** A public address for privacy questions. */
  contactEmail: null,
  /** Set once a lawyer has checked both pages. */
  reviewed: false,
  updated: "25 December 2026",
};

/** Youngest age for having an account. */
export const MIN_AGE = 16;
/** We aim to answer privacy requests within this many days. */
export const ANSWER_DAYS = 30;
/** An unconfirmed request is deleted after this many days; a closed one is kept this long as a record. */
export const UNCONFIRMED_DAYS = 7;
export const CLOSED_DAYS = 365;

export const isDraft = !LEGAL.reviewed || !LEGAL.operator || !LEGAL.country || !LEGAL.contactEmail;
