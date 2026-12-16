import "server-only";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

/**
 * File storage for photos and documents. Stored on local disk under UPLOAD_DIR.
 * Swap this module for S3 / Supabase Storage when deploying somewhere without a disk.
 */

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif"]);
export const ALLOWED_TYPES = new Set([...IMAGE_TYPES, "application/pdf"]);
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function root() {
  return path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR || "./data/uploads");
}

function resolveKey(key: string) {
  const full = path.resolve(root(), key);
  if (!full.startsWith(root() + path.sep)) throw new Error("Invalid storage key");
  return full;
}

export async function saveUpload(file: File) {
  if (!ALLOWED_TYPES.has(file.type)) throw new Error(`${file.name}: only photos and PDFs can be uploaded.`);
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is larger than 25 MB.`);
  const buf = Buffer.from(await file.arrayBuffer());
  const id = randomUUID();
  const dir = id.slice(0, 2);
  await mkdir(path.join(root(), dir), { recursive: true });

  let storageKey: string;
  let mimeType = file.type;
  let thumbKey: string | null = null;

  if (IMAGE_TYPES.has(file.type)) {
    const img = sharp(buf, { failOn: "none" }).rotate();
    // Keep the original quality but store a web-friendly format (HEIC does not display in most browsers).
    if (file.type === "image/heic" || file.type === "image/heif") {
      storageKey = `${dir}/${id}.jpg`;
      mimeType = "image/jpeg";
      await writeFile(resolveKey(storageKey), await img.clone().jpeg({ quality: 90 }).toBuffer());
    } else {
      storageKey = `${dir}/${id}${path.extname(file.name).toLowerCase() || ".img"}`;
      await writeFile(resolveKey(storageKey), buf);
    }
    thumbKey = `${dir}/${id}.thumb.webp`;
    await writeFile(resolveKey(thumbKey), await img.clone().resize(480, 480, { fit: "cover" }).webp({ quality: 80 }).toBuffer());
  } else {
    storageKey = `${dir}/${id}.pdf`;
    await writeFile(resolveKey(storageKey), buf);
  }
  return { storageKey, thumbKey, mimeType };
}

export async function readStored(key: string) {
  return readFile(resolveKey(key));
}

export async function deleteStored(...keys: (string | null)[]) {
  await Promise.all(keys.filter((k): k is string => !!k).map((k) => unlink(resolveKey(k)).catch(() => undefined)));
}
