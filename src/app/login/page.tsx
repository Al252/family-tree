import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthShell } from "@/components/account/AuthShell";
import { familyPasswordSet } from "@/lib/session";
import { countUsers, currentUser } from "@/server/auth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/tree";
  if (await currentUser()) redirect(next);
  // Nobody has an account yet: go straight to setting up the first one.
  if ((await countUsers()) === 0) redirect("/signup");
  return (
    <>
      <LoginForm next={next} />
      <p className="mt-6 text-sm text-muted">
        {familyPasswordSet() ? (
          <>
            New here?{" "}
            <Link href={`/signup${next !== "/tree" ? `?next=${encodeURIComponent(next)}` : ""}`} className="link">
              Create an account
            </Link>{" "}
            with the family password or an invite link.
          </>
        ) : (
          <>New here? Ask the tree’s owner for an invite link.</>
        )}
      </p>
      <p className="mt-2 text-sm text-muted">Forgot your password? Ask the tree’s owner for a reset link.</p>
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
