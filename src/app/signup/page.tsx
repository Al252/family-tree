import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { acceptInvite } from "@/app/actions/auth";
import { RunButton } from "@/components/family/RunButton";
import { db, schema } from "@/db";
import { AuthShell } from "@/components/account/AuthShell";
import { ROLE_LABELS, currentUser } from "@/server/auth";
import { hashToken } from "@/server/passwords";
import { SignupForm } from "./SignupForm";

export const metadata = { title: "Create an account" };

async function Content({ searchParams }: { searchParams: PageProps<"/signup">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/tree";
  const invite = typeof sp.invite === "string" ? sp.invite : null;
  const me = await currentUser();

  if (invite) {
    const [row] = await db
      .select({ role: schema.accountTokens.role, family: schema.trees.name })
      .from(schema.accountTokens)
      .innerJoin(schema.trees, eq(schema.trees.id, schema.accountTokens.treeId))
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
          <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Invite link expired</h1>
          <p className="text-sm text-muted">This link has expired or was already used. Ask the person who sent it for a new one.</p>
          <Link href={me ? "/join" : "/login"} className="btn-secondary mt-6">
            {me ? "Find your family" : "Sign in"}
          </Link>
        </>
      );
    const role = ROLE_LABELS[row.role ?? "viewer"].toLowerCase();
    if (me)
      return (
        <>
          <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Join {row.family}</h1>
          <p className="mb-5 text-sm text-muted">
            You’ve been invited as {role}. You’re signed in as {me.name}.
          </p>
          <RunButton action={acceptInvite.bind(null, invite)} label="Join this family" className="btn-primary" />
        </>
      );
    return (
      <>
        <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Join {row.family}</h1>
        <p className="mb-5 text-sm text-muted">You’ve been invited as {role}.</p>
        <SignupForm next={next} invite={invite} />
        <p className="mt-6 text-sm text-muted">
          Already have an account? <Link href={`/login?next=${encodeURIComponent(`/signup?invite=${invite}`)}`} className="link">Sign in</Link>
        </p>
      </>
    );
  }

  if (me) redirect(next);
  return (
    <>
      <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Create your account</h1>
      <p className="mb-5 text-sm text-muted">Next, you’ll find your family by surname or start a new one.</p>
      <SignupForm next={next} invite={null} />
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
