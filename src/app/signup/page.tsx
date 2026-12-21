import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthShell } from "@/components/account/AuthShell";
import { familyPasswordSet } from "@/lib/session";
import { ROLE_LABELS, countUsers, currentUser } from "@/server/auth";
import { hashToken } from "@/server/passwords";
import { SignupForm } from "./SignupForm";

export const metadata = { title: "Create an account" };

async function Content({ searchParams }: { searchParams: PageProps<"/signup">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/tree";
  const invite = typeof sp.invite === "string" ? sp.invite : null;
  if (await currentUser()) redirect(next);
  const first = (await countUsers()) === 0;

  if (first) {
    return (
      <>
        <h1 className="mb-2 font-display text-2xl font-semibold">Set up your account</h1>
        <p className="mb-5 text-sm text-muted">
          You’re the first one here, so you’ll be the tree’s owner and can invite the rest of the family.
        </p>
        <SignupForm next={next} invite={null} askFamilyPassword={familyPasswordSet()} />
      </>
    );
  }

  if (invite) {
    const [row] = await db
      .select({ role: schema.accountTokens.role })
      .from(schema.accountTokens)
      .where(
        and(
          eq(schema.accountTokens.tokenHash, hashToken(invite)),
          eq(schema.accountTokens.kind, "invite"),
          isNull(schema.accountTokens.usedAt),
          gt(schema.accountTokens.expiresAt, new Date()),
        ),
      );
    if (!row)
      return (
        <>
          <h1 className="mb-2 font-display text-2xl font-semibold">Invite link expired</h1>
          <p className="text-sm text-muted">This link has expired or was already used. Ask the person who sent it for a new one.</p>
          <Link href="/login" className="btn-secondary mt-6">
            Sign in
          </Link>
        </>
      );
    return (
      <>
        <h1 className="mb-2 font-display text-2xl font-semibold">Join the family tree</h1>
        <p className="mb-5 text-sm text-muted">You’ve been invited as {ROLE_LABELS[row.role ?? "viewer"].toLowerCase()}.</p>
        <SignupForm next={next} invite={invite} askFamilyPassword={false} />
        <p className="mt-6 text-sm text-muted">
          Already have an account? <Link href="/login" className="link">Sign in</Link>
        </p>
      </>
    );
  }

  if (!familyPasswordSet())
    return (
      <>
        <h1 className="mb-2 font-display text-2xl font-semibold">Invite needed</h1>
        <p className="text-sm text-muted">To join, ask the tree’s owner for an invite link.</p>
        <Link href="/login" className="btn-secondary mt-6">
          Sign in
        </Link>
      </>
    );

  return (
    <>
      <h1 className="mb-2 font-display text-2xl font-semibold">Create your account</h1>
      <SignupForm next={next} invite={null} askFamilyPassword />
      <p className="mt-6 text-sm text-muted">
        Already have an account? <Link href="/login" className="link">Sign in</Link>
      </p>
    </>
  );
}

export default function SignupPage(props: PageProps<"/signup">) {
  return (
    <AuthShell>
      <Suspense>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </AuthShell>
  );
}
