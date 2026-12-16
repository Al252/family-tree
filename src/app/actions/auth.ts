"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, checkPassword, createSessionToken } from "@/lib/session";

export async function login(_prev: { error?: string }, fd: FormData): Promise<{ error?: string }> {
  const password = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "/");
  if (!(await checkPassword(password))) return { error: "That password is not right." };
  const { token, expires } = await createSessionToken();
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires,
    path: "/",
  });
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
