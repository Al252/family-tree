"use client";

import { useRef, useState, useTransition } from "react";
import type { FormState } from "@/app/actions/people";

const MAX_EDGE = 2560;
const SEND_LIMIT = 3.8 * 1024 * 1024;

/** Shrink big photos in the browser so each upload fits the host's request limit. */
async function prepare(file: File): Promise<File> {
  const resizable = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  if (!resizable || file.size < 1.5 * 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function PhotoUpload({ action }: { action: (prev: FormState, fd: FormData) => Promise<FormState> }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (fd: FormData) => {
    const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    const caption = String(fd.get("caption") ?? "");
    if (!files.length) {
      setError("Choose at least one photo.");
      return;
    }
    setError(null);
    start(async () => {
      const problems: string[] = [];
      // One file per request keeps each request small.
      for (const [i, original] of files.entries()) {
        setProgress(`Uploading ${i + 1} of ${files.length}…`);
        const file = await prepare(original);
        if (file.size > SEND_LIMIT) {
          problems.push(`${original.name} is too large to upload (limit about 4 MB for PDFs and GIFs).`);
          continue;
        }
        const one = new FormData();
        one.set("files", file);
        one.set("caption", caption);
        const res = await action({}, one);
        if (res.error) problems.push(res.error);
      }
      setProgress(null);
      if (problems.length) setError(problems.join(" "));
      else formRef.current?.reset();
    });
  };

  return (
    <form ref={formRef} action={submit} className="flex flex-col gap-3 rounded-xl border border-dashed border-line-strong bg-ground/60 p-4">
      <label htmlFor="photo-files" className="text-sm font-semibold">
        Add photos or documents
      </label>
      <input id="photo-files" name="files" type="file" multiple accept="image/*,application/pdf" className="w-full min-w-0 text-sm file:mr-3 file:cursor-pointer file:rounded-xl file:border-0 file:bg-accent-soft file:px-4 file:py-2.5 file:font-extrabold file:text-accent-strong" />
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="photo-caption" className="sr-only">
          Caption
        </label>
        <input id="photo-caption" name="caption" placeholder="Caption (optional)" className="field flex-1" />
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? progress ?? "Uploading…" : "Upload"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
