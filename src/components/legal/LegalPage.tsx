import Link from "next/link";
import { LogoMark } from "@/components/icons";
import { LEGAL, isDraft } from "@/lib/legal";
import { LegalLinks } from "./LegalLinks";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 py-8 md:p-10">
      <Link href="/" className="flex items-center gap-2.5 text-accent">
        <LogoMark />
        <span className="font-display text-xl font-semibold text-ink">Family Tree</span>
      </Link>
      {isDraft && (
        <p role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This is a draft. It describes how the site works today, but it hasn’t been checked by a lawyer yet.
        </p>
      )}
      <article className="card flex flex-col gap-4 p-6 text-[15px] leading-relaxed text-ink-2 md:p-10 [&_h2]:mt-5 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink">{title}</h1>
          <p className="mt-1 text-sm text-muted">Last updated {LEGAL.updated}</p>
        </div>
        {children}
      </article>
      <LegalLinks />
    </main>
  );
}

export function Operator() {
  return (
    <p>
      {LEGAL.operator ? (
        <>
          Family Tree is run by {LEGAL.operator}
          {LEGAL.country && <>, based in {LEGAL.country}</>}.
        </>
      ) : (
        "Family Tree is a small site run by one person, in a pilot with a few families. Their name and country will be added here before this stops being a draft."
      )}{" "}
      In this page, “we” means whoever runs the site.
    </p>
  );
}

export function Contact() {
  return (
    <p>
      Use the{" "}
      <Link href="/removal" className="link">
        privacy request form
      </Link>
      , which also takes questions and complaints
      {LEGAL.contactEmail && (
        <>
          , or write to{" "}
          <a href={`mailto:${LEGAL.contactEmail}`} className="link">
            {LEGAL.contactEmail}
          </a>
        </>
      )}
      . You don’t need an account.
    </p>
  );
}
