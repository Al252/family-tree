"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { emailEnabled } from "@/server/email";
import { currentUser } from "@/server/auth";
import { allow, clientIp, looksAutomated } from "@/server/limits";
import { siteOperatorId } from "@/server/members";
import { answerRequest, askFamily, confirmRequest, fileRequest, removeMatch } from "@/server/privacy-requests";

const KINDS = ["remove", "correct", "copy", "other"];
const ABOUT = ["self", "child", "other", "died"];
const EMAIL_RE = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/;

export interface RequestState {
  error?: string;
  ok?: string;
  fields?: Record<string, string>;
}

/** The public form. It says the same thing whether or not we hold anything about the person. */
export async function sendPrivacyRequest(_prev: RequestState, fd: FormData): Promise<RequestState> {
  const get = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
  const fields = {
    kind: get("kind", 20),
    about: get("about", 20),
    personName: get("personName", 120),
    familyName: get("familyName", 120),
    details: get("details", 2000),
    requesterName: get("requesterName", 100),
    requesterEmail: get("requesterEmail", 254).toLowerCase(),
  };
  const fail = (error: string) => ({ error, fields });
  if (looksAutomated(fd)) return fail("Could not send the request. Reload the page and try again.");
  if (!KINDS.includes(fields.kind) || !ABOUT.includes(fields.about)) return fail("Choose what you’d like and who it’s about.");
  if (!fields.personName) return fail("Enter the person’s full name.");
  if (!fields.requesterName) return fail("Enter your name.");
  if (!EMAIL_RE.test(fields.requesterEmail)) return fail("Enter a valid email address.");
  if (!(await allow("privacyIp", await clientIp())) || !(await allow("privacyEmail", fields.requesterEmail)))
    return fail("You’ve sent several requests already. Try again tomorrow.");
  try {
    await fileRequest({ ...fields, familyName: fields.familyName || null, details: fields.details || null });
  } catch (e) {
    console.error("Privacy request failed:", e instanceof Error ? e.message : e);
    return fail("We couldn’t send your confirmation email just now. Check the address, or try again in a few minutes.");
  }
  return {
    ok: emailEnabled()
      ? `Nearly done. We sent a link to ${fields.requesterEmail}. Open it to confirm your request. Check your spam folder if it doesn’t arrive in a few minutes.`
      : "Your request has been sent. We’ll answer by email.",
  };
}

/** From the emailed link. A button rather than the link itself, so mail scanners that open links don't confirm it. */
export async function confirmPrivacyRequest(token: string): Promise<{ error?: string }> {
  if (!(await confirmRequest(token))) return { error: "This link has expired or was already used." };
  redirect("/removal/done");
}

async function asOperator(run: () => Promise<void>): Promise<{ error?: string }> {
  const me = await currentUser();
  if (!me || (await siteOperatorId()) !== me.id) return { error: "Only the person who runs the site can do this." };
  try {
    await run();
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong." };
  }
  revalidatePath("/", "layout");
  return {};
}

export async function askFamilyAbout(requestId: string, personId: string) {
  return asOperator(() => askFamily(requestId, personId));
}

export async function removePersonFor(requestId: string, personId: string) {
  return asOperator(() => removeMatch(requestId, personId));
}

export async function answerPrivacyRequest(requestId: string, _prev: { error?: string }, fd: FormData) {
  const reply = String(fd.get("reply") ?? "").trim().slice(0, 4000);
  if (!reply) return { error: "Write a reply first." };
  return asOperator(() => answerRequest(requestId, reply));
}
