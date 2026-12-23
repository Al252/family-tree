/** When to remind people about a change-of-head deadline. */

const DAY = 24 * 60 * 60 * 1000;

export interface Deadlines {
  status: string;
  votingEndsAt: Date | null;
  objectionEndsAt: Date | null;
  revocableUntil: Date | null;
}

/**
 * The reminder due now, if any. The stage names it, so each is sent once. The daily run can be an hour late,
 * so "1 day before" means the last run that still leaves time to act.
 */
export function dueReminder(s: Deadlines, now = Date.now()): { stage: string; deadline: Date } | null {
  const steps: [Date | null, number[], string] | null =
    s.status === "voting"
      ? [s.votingEndsAt, [2], "vote"]
      : s.status === "awaiting_heads"
        ? [s.objectionEndsAt, [1.5, 3], "answer"]
        : s.status === "completed"
          ? [s.revocableUntil, [1.5], "revoke"]
          : null;
  if (!steps?.[0]) return null;
  const [deadline, days, name] = steps as [Date, number[], string];
  const left = deadline.getTime() - now;
  if (left <= 0) return null;
  const step = days.find((d) => left <= d * DAY);
  return step ? { stage: `${name}-${step}`, deadline } : null;
}

/** "Tuesday 5 January, 14:30 UTC": members may be in different time zones, so the zone is spelled out. */
export function deadlineLabel(d: Date) {
  const day = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${day}, ${time} UTC`;
}
