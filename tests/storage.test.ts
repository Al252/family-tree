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
