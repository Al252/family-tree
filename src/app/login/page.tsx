import { Suspense } from "react";
import { LogoMark } from "@/components/icons";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") ? sp.next : "/tree";
  return <LoginForm next={next} />;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <main className="dot-grid flex min-h-dvh items-center justify-center p-6">
      <div className="card w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-2.5 text-accent">
          <LogoMark />
          <span className="font-display text-xl font-semibold text-ink">Family Tree</span>
        </div>
        <Suspense>
          <Form searchParams={props.searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
