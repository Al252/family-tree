import Link from "next/link";
import { AuthShell } from "@/components/account/AuthShell";
import { RequestForm } from "@/components/privacy/RequestForm";
import { ANSWER_DAYS } from "@/lib/legal";

export const metadata = { title: "Ask to be removed" };

export default function RemovalPage() {
  return (
    <AuthShell plain title="Ask to be removed" wide>
      <p className="mb-5 text-sm text-muted">
        If a relative added you or your child to a family tree here, you can ask us to take the details off, correct them or send you a copy. You don’t
        need an account. We aim to answer within {ANSWER_DAYS} days. We may ask the family’s heads to act on it, but we won’t tell them who asked. See the{" "}
        <Link href="/privacy" className="link">
          privacy policy
        </Link>
        .
      </p>
      <RequestForm />
    </AuthShell>
  );
}
