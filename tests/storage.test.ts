import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { supabaseBackend } = await import("@/server/storage");

describe("supabaseBackend", () => {
  it("creates the bucket once, then uploads, downloads and deletes with the service key", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fake = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/bucket")) return new Response("{}", { status: calls.length === 1 ? 200 : 409 });
      if (init?.method === "POST") return new Response("{}", { status: 200 });
      if (!init?.method) return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      return new Response("[]", { status: 200 });
    });
    const b = supabaseBackend("https://abc.supabase.co/", "svc", "family-media", fake as unknown as typeof fetch);
    await b.put("ab/x y.jpg", Buffer.from("hi"), "image/jpeg");
    await b.put("ab/z.webp", Buffer.from("hi"), "image/webp");
    expect((await b.get("ab/x y.jpg")).length).toBe(3);
    await b.remove(["ab/x y.jpg"]);

    expect(calls.filter((c) => c.url.endsWith("/bucket"))).toHaveLength(1);
    expect(calls[1].url).toBe("https://abc.supabase.co/storage/v1/object/family-media/ab/x%20y.jpg");
    expect((calls[1].init!.headers as Record<string, string>).Authorization).toBe("Bearer svc");
    const del = calls.at(-1)!;
    expect(del.init!.method).toBe("DELETE");
    expect(JSON.parse(del.init!.body as string)).toEqual({ prefixes: ["ab/x y.jpg"] });
  });

  it("sends new sb_secret keys only in the apikey header", async () => {
    const seen: Record<string, string>[] = [];
    const fake = vi.fn(async (_url: string, init?: RequestInit) => {
      seen.push(init?.headers as Record<string, string>);
      return new Response("{}", { status: 200 });
    });
    const b = supabaseBackend("https://abc.supabase.co", "sb_secret_abc", "m", fake as unknown as typeof fetch);
    await b.put("a/b.jpg", Buffer.from("x"), "image/jpeg");
    for (const h of seen) {
      expect(h.apikey).toBe("sb_secret_abc");
      expect(h.Authorization).toBeUndefined();
    }
  });

  it("surfaces upload failures", async () => {
    const fake = vi.fn(async (url: string) => new Response("{}", { status: url.endsWith("/bucket") ? 409 : 500 }));
    const b = supabaseBackend("https://abc.supabase.co", "svc", "m", fake as unknown as typeof fetch);
    await expect(b.put("a/b.jpg", Buffer.from("x"), "image/jpeg")).rejects.toThrow(/500/);
  });
});

describe("resolveSupabaseUrl", async () => {
  const { resolveSupabaseUrl, resolveSupabaseKey } = await import("@/server/storage");
  it("prefers explicit settings", () => {
    expect(resolveSupabaseUrl({ SUPABASE_URL: "https://x.supabase.co" })).toBe("https://x.supabase.co");
    expect(resolveSupabaseUrl({ SUPABASE_URL: "https://x.supabase.co/rest/v1/" })).toBe("https://x.supabase.co");
    expect(resolveSupabaseUrl({ SUPABASE_URL: " x.supabase.co/ " })).toBe("https://x.supabase.co");
    expect(resolveSupabaseUrl({ SUPABASE_URL: '"https://x.supabase.co/storage/v1"' })).toBe("https://x.supabase.co");
    expect(
      resolveSupabaseUrl({ SUPABASE_URL: "not a url", DATABASE_URL: "postgresql://postgres.abc123:pw@aws-0-eu.pooler.supabase.com:6543/postgres" }),
    ).toBe("https://abc123.supabase.co");
    expect(resolveSupabaseUrl({ NEXT_PUBLIC_SUPABASE_URL: "https://y.supabase.co" })).toBe("https://y.supabase.co");
  });
  it("works it out from a Supabase pooler or direct connection string", () => {
    expect(
      resolveSupabaseUrl({ DATABASE_URL: "postgresql://postgres.abcd1234:pw@aws-0-eu-west-2.pooler.supabase.com:6543/postgres" }),
    ).toBe("https://abcd1234.supabase.co");
    expect(resolveSupabaseUrl({ DATABASE_URL: "postgresql://postgres:pw@db.efgh5678.supabase.co:5432/postgres" })).toBe(
      "https://efgh5678.supabase.co",
    );
    expect(resolveSupabaseUrl({ DATABASE_URL: "postgres://postgres@localhost:5432/x" })).toBeNull();
  });
  it("accepts either key name", () => {
    expect(resolveSupabaseKey({ SUPABASE_SECRET_KEY: " sb_secret_1 " })).toBe("sb_secret_1");
    expect(resolveSupabaseKey({})).toBeNull();
  });
});
