import { createHash, timingSafeEqual } from "node:crypto";
import { runDaily } from "@/server/daily";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Called once a day by Vercel (see vercel.json), which sends CRON_SECRET. Refused if the secret isn't set. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) return new Response("Not allowed", { status: 401 });
  const result = await runDaily();
  return Response.json(result, { status: result.failed.length ? 500 : 200 });
}
