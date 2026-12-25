import { Suspense } from "react";
import { Loading, Page, PageHeader } from "@/components/PageHeader";
import { GedcomImport } from "@/components/import/GedcomImport";
import { hasRole, requirePageUser } from "@/server/auth";

async function ImportSection() {
  if (!hasRole(await requirePageUser(), "editor"))
    return (
      <p className="card p-6 text-sm text-muted">
        Your account has view-only access, so you can export but not import. Ask an owner if you need editor access.
      </p>
    );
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
    <Page>
      <PageHeader title="Import and export" />
      <div className="flex flex-col gap-10">
        <section>
          <h2 className="title-2">Bring in a family file</h2>
          <Suspense fallback={<Loading />}>
            <ImportSection />
          </Suspense>
        </section>
        <section className="card p-6">
          <h2 className="title-2">Export and back up</h2>
          <p className="mt-1 text-sm text-muted">Your family’s data stays yours. Download it any time.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <a href="/export/gedcom" className="btn-primary">
              Download GEDCOM (.ged)
            </a>
            <a href="/export/backup" className="btn-secondary">
              Download full backup (.json)
            </a>
          </div>
          <p className="mt-3 text-xs text-muted">
            GEDCOM opens in any genealogy program. The backup holds the whole tree and the board messages you can see, but not the photo files themselves.
          </p>
        </section>
      </div>
    </Page>
  );
}
