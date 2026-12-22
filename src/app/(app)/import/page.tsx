import { Suspense } from "react";
import { GedcomImport } from "@/components/import/GedcomImport";
import { hasRole, requirePageUser } from "@/server/auth";

async function ImportSection() {
  if (!hasRole(await requirePageUser(), "editor"))
    return <p className="card p-6 text-sm text-muted">Your account has view-only access, so you can export but not import. Ask an owner if you need editor access.</p>;
  return (
    <>
      <p className="mt-1 mb-4 text-sm text-muted">Nothing is added until you confirm in step 2.</p>
      <GedcomImport />
    </>
  );
}

export const metadata = { title: "Import and export" };

export default function ImportPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 md:p-8">
      <section>
        <h1 className="font-display text-2xl font-semibold md:text-[28px]">Import</h1>
        <Suspense fallback={<p className="mt-2 text-sm text-muted">Loading…</p>}>
          <ImportSection />
        </Suspense>
      </section>
      <section className="card p-6">
        <h2 className="text-lg font-semibold">Export and back up</h2>
        <p className="mt-1 text-sm text-muted">Your family’s data stays yours. Download it any time.</p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <a href="/export/gedcom" className="btn-primary">
            Download GEDCOM (.ged)
          </a>
          <a href="/export/backup" className="btn-secondary">
            Download full backup (.json)
          </a>
        </div>
        <p className="mt-3 text-xs text-muted">GEDCOM opens in any genealogy program. The backup holds everything this app stores, except the photo files themselves.</p>
      </section>
    </main>
  );
}
