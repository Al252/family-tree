import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { confirmEmail } from "@/app/actions/auth";
import { AuthShell } from "@/components/account/AuthShell";
import { RunButton } from "@/components/family/RunButton";
import { findConfirmation } from "@/server/account-links";
import { currentUser } from "@/server/auth";

export const metadata = { title: "Confirm your email", referrer: "no-referrer" as const };

async function Content({ params }: { params: PageProps<"/confirm/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const me = await currentUser();
  const onward = (
    <Link href={me ? (me.treeId ? "/tree" : "/join") : "/login"} className="btn-primary mt-6">
      {me ? "Continue" : "Sign in"}
    </Link>
  );
  if (token === "done")
    return (
      <>
        <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Email confirmed</h1>
        <p className="text-sm text-muted">Thank you. Notices from your family will come to this address.</p>
        {onward}
      </>
    );
  const link = await findConfirmation(token);
  if (!link)
    return (
      <>
        <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Link expired</h1>
        <p className="text-sm text-muted">This link has expired or was already used. {me ? "If your email still isn’t confirmed, you can send a new one from Settings." : "Sign in to check, or to get a new one."}</p>
        {onward}
      </>
    );
  return (
    <>
      <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Confirm your email</h1>
      <p className="mb-5 text-sm text-muted">
        Use <span className="font-semibold text-ink">{link.email}</span> for your Family Tree account? If you didn’t sign up, just close this page.
      </p>
      <RunButton action={confirmEmail.bind(null, token)} label="Yes, confirm it" pendingLabel="Confirming…" className="btn-primary" />
    </>
  );
}

export default function ConfirmPage(props: PageProps<"/confirm/[token]">) {
  return (
    <AuthShell>
      <Suspense>
        <Content params={props.params} />
      </Suspense>
    </AuthShell>
  );
}
