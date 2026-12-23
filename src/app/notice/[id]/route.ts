import { NextResponse } from "next/server";
import { currentUser } from "@/server/auth";
import { openNotice } from "@/server/notices";

/** Open a notice, from the inbox or an email. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const me = await currentUser();
  const path = me ? await openNotice(me.id, id) : `/login?next=${encodeURIComponent(`/notice/${id}`)}`;
  return NextResponse.redirect(new URL(path, request.url));
}
