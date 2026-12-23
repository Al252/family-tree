import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { confirmPrivacyRequest } from "@/app/actions/privacy";
import { AuthShell } from "@/components/account/AuthShell";
import { RunButton } from "@/components/family/RunButton";
import { ANSWER_DAYS } from "@/lib/legal";
import { isWaitingToConfirm } from "@/server/privacy-requests";

export const metadata = { title: "Confirm your request", referrer: "no-referrer" as const };

async function Content({ params }: { params: PageProps<"/removal/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  if (token === "done")
    return (
      <>
        <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Request confirmed</h1>
        <p className="text-sm text-muted">Thank you. We’ll look into it and answer by email, normally within {ANSWER_DAYS} days.</p>
      </>
    );
  if (!(await isWaitingToConfirm(token)))
    return (
      <>
        <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Link expired</h1>
        <p className="text-sm text-muted">This link has expired or was already used. If you already confirmed your request, there’s nothing more to do.</p>
        <Link href="/removal" className="btn-secondary mt-6">
          Send a new request
        </Link>
      </>
    );
  return (
    <>
      <h1 className="mb-2 text-[32px] leading-tight font-semibold tracking-tight">Confirm your request</h1>
      <p className="mb-5 text-sm text-muted">Did you send a privacy request to Family Tree? If not, just close this page.</p>
      <RunButton action={confirmPrivacyRequest.bind(null, token)} label="Yes, send my request" pendingLabel="Confirming…" className="btn-primary" />
    </>
  );
}

export default function ConfirmRequestPage(props: PageProps<"/removal/[token]">) {
  return (
    <AuthShell plain>
      <Suspense>
        <Content params={props.params} />
      </Suspense>
    </AuthShell>
  );
}
