import Link from "next/link";

export function ViewOnlyNotice({ what = "make changes" }: { what?: string }) {
  return (
    <div className="card p-6">
      <h1 className="font-display text-2xl font-semibold">View-only access</h1>
      <p className="mt-2 text-sm text-muted">Your account can look at the tree but not {what}. Ask an owner if you need editor access.</p>
      <Link href="/tree" className="btn-secondary mt-4">
        Back to the tree
      </Link>
    </div>
  );
}
