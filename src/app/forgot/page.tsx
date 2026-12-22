import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { AuthShell } from "@/components/account/AuthShell";
import { ForgotForm } from "@/components/account/EmailForms";
import { emailEnabled } from "@/server/email";

export const metadata = { title: "Forgot your password?" };

async function Content() {
  await connection(); // whether email is set up is read when the page is opened, not when it is built
  return emailEnabled() ? (
    <>
      <p className="mb-5 text-sm text-muted">Enter the email you signed up with, and we’ll send you a link to choose a new one.</p>
      <ForgotForm />
    </>
  ) : (
    <p className="text-sm text-muted">This site can’t send email yet. Ask your family’s owner for a reset link.</p>
  );
}

export default function ForgotPage() {
  return (
    <AuthShell title="Forgot your password?">
      <Suspense>
        <Content />
      </Suspense>
      <Link href="/login" className="link mt-6 inline-block text-sm">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
