"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { importGedcom, previewGedcom } from "@/app/actions/gedcom";

export function GedcomImport() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, previewAction, previewing] = useActionState(previewGedcom, null);
  const [result, importAction, importing] = useActionState(importGedcom, null);

  // The confirm step re-sends the same file, so nothing is stored between steps.
  // GEDCOM is plain text and shrinks about 8x when gzipped, which keeps big trees under upload limits.
  const withFile = (action: (fd: FormData) => void) => async (fd: FormData) => {
    if (file) {
      if (typeof CompressionStream !== "undefined") {
        const gz = await new Response(file.stream().pipeThrough(new CompressionStream("gzip"))).blob();
        fd.set("file", new File([gz], file.name + ".gz", { type: "application/gzip" }));
        fd.set("gzip", "1");
      } else fd.set("file", file);
    }
    action(fd);
  };

  if (result?.ok && result.imported) {
    return (
      <div className="card p-6">
        <h2 className="font-display text-[22px] leading-tight">Import finished</h2>
        <p className="mt-2 text-sm text-ink-2">
          Added {result.imported.people} people and {result.imported.families} families
          {result.imported.merged ? `, and matched ${result.imported.merged} people who were already in the tree` : ""}.
        </p>
        {!!result.warnings?.length && <Warnings list={result.warnings} />}
        <Link href="/tree" className="btn-primary mt-4">
          Open the tree
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form action={withFile(previewAction)} className="card flex flex-col gap-4 p-6">
        <label htmlFor="ged" className="text-lg font-semibold">
          1. Choose a GEDCOM file
        </label>
        <p className="-mt-2 text-sm text-muted">Export a .ged file from Ancestry, MyHeritage, FamilySearch, Gramps or another program.</p>
        <input
          ref={fileRef}
          id="ged"
          type="file"
          accept=".ged,.gedcom,text/plain"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="w-full min-w-0 text-sm file:mr-3 file:cursor-pointer file:rounded-xl file:border-0 file:bg-accent-soft file:px-4 file:py-2.5 file:font-extrabold file:text-accent-strong"
        />
        <div>
          <button className="btn-secondary" disabled={!file || previewing}>
            {previewing ? "Reading file…" : "Check file"}
          </button>
        </div>
        {preview?.error && (
          <p role="alert" className="text-sm text-danger">
            {preview.error}
          </p>
        )}
      </form>

      {preview?.ok && (
        <form action={withFile(importAction)} className="card flex flex-col gap-4 p-6">
          <h2 className="font-display text-[22px] leading-tight">2. Review and import</h2>
          <dl className="grid grid-cols-3 gap-3 text-center">
            {[
              ["People", preview.people],
              ["Families", preview.families],
              ["Events", preview.events],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-ground p-3">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="text-xl font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted">
            {preview.fileName}
            {preview.sourceSystem ? ` · from ${preview.sourceSystem}` : ""}
            {preview.version ? ` · GEDCOM ${preview.version}` : ""}
          </p>
          {!!preview.duplicates?.length && (
            <div className="rounded-xl border border-line p-4">
              <p className="text-sm font-semibold">{preview.duplicates.length} people look like they are already in your tree</p>
              <p className="mt-1 text-xs text-muted">Same name and birth year.</p>
              <ul className="mt-2 max-h-40 overflow-y-auto text-sm text-ink-2">
                {preview.duplicates.map((d, i) => (
                  <li key={i}>
                    {d.name}
                    {d.year ? ` (${d.year})` : ""}
                  </li>
                ))}
              </ul>
              <label className="mt-3 flex items-center gap-2 text-sm">
                <input type="checkbox" name="merge" defaultChecked /> Use the existing person instead of adding a copy
              </label>
            </div>
          )}
          {!!preview.warnings?.length && <Warnings list={preview.warnings} />}
          {result?.error && (
            <p role="alert" className="text-sm text-danger">
              {result.error}
            </p>
          )}
          <div>
            <button className="btn-primary" disabled={importing}>
              {importing ? "Importing…" : `Import ${preview.people} people`}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function Warnings({ list }: { list: string[] }) {
  return (
    <details className="rounded-xl bg-ground p-3 text-sm">
      <summary className="cursor-pointer font-medium">{list.length} notes about the file</summary>
      <ul className="mt-2 list-disc pl-5 text-ink-2">
        {list.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </details>
  );
}
