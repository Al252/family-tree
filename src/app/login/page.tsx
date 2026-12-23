import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthShell } from "@/components/account/AuthShell";
import { currentUser } from "@/server/auth";
import { emailEnabled } from "@/server/email";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/tree";
  if (await currentUser()) redirect(next);
  return (
    <>
      {sp.deleted === "1" && (
        <p role="status" className="mb-4 text-sm text-accent">
          Your account has been deleted.
        </p>
      )}
      <h1 className="mb-6 text-[32px] leading-tight font-semibold tracking-tight">Welcome back</h1>
      <LoginForm next={next} />
      <p className="mt-6 text-sm text-muted">
        New here?{" "}
        <Link href={`/signup${next !== "/tree" ? `?next=${encodeURIComponent(next)}` : ""}`} className="link">
          Create an account
        </Link>
      </p>
      <p className="mt-2 text-sm text-muted">
        Forgot your password?{" "}
        {emailEnabled() ? (
          <Link href="/forgot" className="link">
            Reset it
          </Link>
        ) : (
          "Ask the tree’s owner for a reset link."
        )}
      </p>
    </>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <AuthShell>
      <Suspense>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </AuthShell>
  );
}
