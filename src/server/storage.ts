import "server-only";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

/**
 * File storage for photos and documents.
 *
 * - With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (a secret key, sb_secret_..., or the legacy service_role key) set, files go to a private
 *   Supabase Storage bucket (SUPABASE_BUCKET, default "family-media"). Use this on Vercel.
 * - Otherwise they are written to local disk under UPLOAD_DIR (local development, or a host with a disk).
 */

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif"]);
export const ALLOWED_TYPES = new Set([...IMAGE_TYPES, "application/pdf"]);
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

interface Backend {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(keys: string[]): Promise<void>;
}

// ---- Local disk ----
function diskRoot() {
  return path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR || "./data/uploads");
}
function diskPath(key: string) {
  const root = diskRoot();
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) throw new Error("Invalid storage key");
  return full;
}
const disk: Backend = {
  async put(key, body) {
    const full = diskPath(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, body);
  },
  get: (key) => readFile(diskPath(key)),
  async remove(keys) {
    await Promise.all(keys.map((k) => unlink(diskPath(k)).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "ENOENT") throw e; // already gone is fine
    })));
  },
};

// ---- Supabase Storage (REST API, no SDK needed) ----
export function supabaseBackend(url: string, serviceKey: string, bucket: string, fetchImpl: typeof fetch = fetch): Backend {
  const base = (normalizeSupabaseUrl(url) ?? url.replace(/\/+$/, "")) + "/storage/v1";
  // New-style secret keys (sb_secret_...) are not JWTs and must go only in the apikey header;
  // legacy service_role JWTs also go in Authorization.
  const headers: Record<string, string> = serviceKey.startsWith("sb_")
    ? { apikey: serviceKey }
    : { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey };
  const objectUrl = (key: string) => `${base}/object/${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  let bucketReady: Promise<void> | null = null;

  const ensureBucket = () =>
    (bucketReady ??= (async () => {
      const res = await fetchImpl(`${base}/bucket`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ id: bucket, name: bucket, public: false }),
      });
      // 200 = created; 400/409 = it already exists.
      if (!res.ok && res.status !== 400 && res.status !== 409) {
        bucketReady = null;
        throw new Error(`Could not prepare photo storage (${res.status}): ${(await res.text()).slice(0, 200)}`);
      }
    })());

  return {
    async put(key, body, contentType) {
      await ensureBucket();
      const res = await fetchImpl(objectUrl(key), {
        method: "POST",
        headers: { ...headers, "Content-Type": contentType, "x-upsert": "true" },
        body: new Uint8Array(body),
      });
      if (!res.ok) throw new Error(`Upload to storage failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    },
    async get(key) {
      const res = await fetchImpl(objectUrl(key), { headers });
      if (!res.ok) throw new Error(`File not found in storage (${res.status}).`);
      return Buffer.from(await res.arrayBuffer());
    },
    async remove(keys) {
      if (!keys.length) return;
      const res = await fetchImpl(`${base}/object/${encodeURIComponent(bucket)}`, {
        method: "DELETE",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: keys }),
      });
      if (!res.ok) throw new Error(`Deleting from storage failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    },
  };
}

/**
 * Find the Supabase project URL: SUPABASE_URL, the name Vercel's Supabase integration uses,
 * or worked out from a Supabase DATABASE_URL (user "postgres.<ref>" or host "db.<ref>.supabase.co").
 */
/**
 * Reduce whatever was pasted ("ref.supabase.co", "https://ref.supabase.co/rest/v1/", with quotes or spaces)
 * to the bare project origin, e.g. "https://ref.supabase.co". Returns null if it is not a usable URL.
 */
export function normalizeSupabaseUrl(raw: string | undefined): string | null {
  const v = (raw ?? "").trim().replace(/^["']|["']$/g, "").trim();
  if (!v) return null;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(v) ? v : `https://${v}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
    return u.origin;
  } catch {
    return null;
  }
}

export function resolveSupabaseUrl(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = normalizeSupabaseUrl(env.SUPABASE_URL) ?? normalizeSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL);
  if (explicit) return explicit;
  const db = env.DATABASE_URL;
  if (!db) return null;
  try {
    const u = new URL(db);
    if (!/supabase\.(co|com)$/.test(u.hostname)) return null;
    const ref = decodeURIComponent(u.username).match(/^postgres\.([a-z0-9]+)$/)?.[1] ?? u.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/)?.[1];
    return ref ? `https://${ref}.supabase.co` : null;
  } catch {
    return null;
  }
}

export function resolveSupabaseKey(env: Record<string, string | undefined> = process.env): string | null {
  return (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "").trim() || null;
}

export function storageMode(): "supabase" | "disk" | "unconfigured" {
  if (resolveSupabaseKey()) return resolveSupabaseUrl() ? "supabase" : "unconfigured";
  // Serverless hosts have no lasting disk, so local storage would lose (or fail to write) every photo.
  return process.env.VERCEL ? "unconfigured" : "disk";
}

let backend: Backend | null = null;
function store(): Backend {
  if (backend) return backend;
  const mode = storageMode();
  if (mode === "unconfigured") {
    throw new Error(
      "Photo storage is not set up. Add SUPABASE_SERVICE_ROLE_KEY (your sb_secret_ key) in the Vercel project settings and redeploy.",
    );
  }
  backend =
    mode === "supabase"
      ? supabaseBackend(resolveSupabaseUrl()!, resolveSupabaseKey()!, process.env.SUPABASE_BUCKET || "family-media")
      : disk;
  return backend;
}

/** Round-trip a tiny file through storage, for the Settings page check. */
export async function checkStorage(): Promise<{ ok: boolean; mode: string; detail: string }> {
  const mode = storageMode();
  try {
    const s = store();
    const key = `_health/${randomUUID()}.txt`;
    await s.put(key, Buffer.from("ok"), "text/plain");
    const back = await s.get(key);
    await s.remove([key]);
    if (back.toString() !== "ok") throw new Error("Read back different content.");
    return {
      ok: true,
      mode,
      detail: mode === "supabase" ? `Supabase Storage at ${new URL(resolveSupabaseUrl()!).host}` : "local disk",
    };
  } catch (e) {
    return { ok: false, mode, detail: e instanceof Error ? e.message : String(e) };
  }
}

export async function saveUpload(file: File) {
  if (!ALLOWED_TYPES.has(file.type)) throw new Error(`${file.name}: only photos and PDFs can be uploaded.`);
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is larger than 25 MB.`);
  const buf = Buffer.from(await file.arrayBuffer());
  const id = randomUUID();
  const dir = id.slice(0, 2);

  let storageKey: string;
  let mimeType = file.type;
  let thumbKey: string | null = null;

  if (IMAGE_TYPES.has(file.type)) {
    const img = sharp(buf, { failOn: "none" }).rotate();
    // HEIC does not display in most browsers, so store it as JPEG.
    if (file.type === "image/heic" || file.type === "image/heif") {
      storageKey = `${dir}/${id}.jpg`;
      mimeType = "image/jpeg";
      await store().put(storageKey, await img.clone().jpeg({ quality: 90 }).toBuffer(), mimeType);
    } else {
      storageKey = `${dir}/${id}${path.extname(file.name).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".img"}`;
      await store().put(storageKey, buf, mimeType);
    }
    thumbKey = `${dir}/${id}.thumb.webp`;
    await store().put(thumbKey, await img.clone().resize(480, 480, { fit: "cover" }).webp({ quality: 80 }).toBuffer(), "image/webp");
  } else {
    storageKey = `${dir}/${id}.pdf`;
    await store().put(storageKey, buf, mimeType);
  }
  return { storageKey, thumbKey, mimeType };
}

export async function readStored(key: string) {
  return store().get(key);
}

export async function deleteStored(...keys: (string | null)[]) {
  await store().remove(keys.filter((k): k is string => !!k));
}
