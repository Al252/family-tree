import { Suspense } from "react";
import { AuthShell } from "@/components/account/AuthShell";
import { ResetForm } from "./ResetForm";

export const metadata = { title: "Reset password" };

async function Form({ params }: { params: PageProps<"/reset/[token]">["params"] }) {
  const { token } = await params;
  return <ResetForm token={token} />;
}

export default function ResetPage(props: PageProps<"/reset/[token]">) {
  return (
    <AuthShell title="Choose a new password">
      <Suspense>
        <Form params={props.params} />
      </Suspense>
    </AuthShell>
  );
}
