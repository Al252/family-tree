import { describe, expect, it, vi } from "vitest";
import { deadlineLabel, dueReminder } from "@/lib/reminders";

vi.mock("server-only", () => ({}));
const { emailSettings, renderEmail, siteUrl } = await import("@/server/email");

const now = Date.UTC(2027, 0, 1, 8);
const inDays = (d: number) => new Date(now + d * 24 * 60 * 60 * 1000);
const none = { votingEndsAt: null, objectionEndsAt: null, revocableUntil: null };

describe("deadline reminders", () => {
  it("reminds heads 3 days before, then on the last run that leaves time to act", () => {
    const at = (d: number) => dueReminder({ ...none, status: "awaiting_heads", objectionEndsAt: inDays(d) }, now)?.stage ?? null;
    expect([7, 3.1, 3, 2, 1.5, 0.6, 0, -1].map(at)).toEqual([null, null, "answer-3", "answer-3", "answer-1.5", "answer-1.5", null, null]);
  });

  it("covers votes and the revoke window, and nothing once it is settled", () => {
    expect(dueReminder({ ...none, status: "voting", votingEndsAt: inDays(1.9) }, now)?.stage).toBe("vote-2");
    expect(dueReminder({ ...none, status: "completed", revocableUntil: inDays(1) }, now)?.stage).toBe("revoke-1.5");
    expect(dueReminder({ ...none, status: "completed" }, now)).toBeNull();
    expect(dueReminder({ ...none, status: "rejected", objectionEndsAt: inDays(1) }, now)).toBeNull();
  });

  it("spells out the time zone", () => {
    expect(deadlineLabel(new Date(Date.UTC(2027, 0, 5, 14, 30)))).toBe("Tuesday 5 January, 14:30 UTC");
  });
});

describe("email", () => {
  it("is off until there is a user and password, and defaults to Gmail", () => {
    expect(emailSettings({})).toBeNull();
    expect(emailSettings({ SMTP_USER: "a@gmail.com" })).toBeNull();
    expect(emailSettings({ SMTP_USER: "a@gmail.com", SMTP_PASSWORD: "abcd efgh ijkl mnop" })).toMatchObject({
      host: "smtp.gmail.com",
      port: 465,
      password: "abcdefghijklmnop",
      from: "Family Tree <a@gmail.com>",
    });
  });

  it("escapes what people typed and links to the site's own address", () => {
    const { html, text } = renderEmail({ to: "x@y.z", subject: "s", paragraphs: ["<b>Hi</b> & bye"], action: { label: "Open", path: "/inbox" } }, "https://tree.example");
    expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt; &amp; bye");
    expect(html).toContain('href="https://tree.example/inbox"');
    expect(text).toContain("Open: https://tree.example/inbox");
  });

  it("takes the site address from settings only", () => {
    expect(siteUrl({ APP_URL: "https://a.example/" })).toBe("https://a.example");
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "b.vercel.app" })).toBe("https://b.vercel.app");
  });
});
