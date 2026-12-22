import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

/** Cheap first gate: a validly signed session cookie. Server code re-checks the user against the database. */
export async function proxy(request: NextRequest) {
  const ok = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/media/") || pathname.startsWith("/export/")) {
    return new NextResponse("Not signed in", { status: 401 });
  }
  const url = new URL("/login", request.url);
  const next = pathname + search;
  if (next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except the sign-in, sign-up, password reset and email confirmation pages, the daily run (which checks its own secret) and static assets.
  matcher: ["/((?!login|signup|reset|forgot|confirm|api/daily$|_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest).*)"],
};
