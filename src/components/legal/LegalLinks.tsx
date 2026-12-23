import Link from "next/link";

export function LegalLinks() {
  return (
    <nav aria-label="Privacy and terms" className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-muted">
      <Link href="/privacy" className="hover:underline">
        Privacy policy
      </Link>
      <Link href="/terms" className="hover:underline">
        Terms
      </Link>
      <Link href="/removal" className="hover:underline">
        Ask to be removed
      </Link>
    </nav>
  );
}
