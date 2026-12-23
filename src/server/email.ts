import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Sending email over SMTP, so any provider works (Gmail, Resend, Brevo, Postmark…).
 * SMTP_USER and SMTP_PASSWORD are required; the rest have defaults that suit a Gmail account.
 * Without them the site still works: confirmations are skipped, and reset links are shared by hand.
 */

export interface Email {
  to: string;
  subject: string;
  /** Paragraphs of plain text. */
  paragraphs: string[];
  /** One main link, shown as a button. Path on this site. */
  action?: { label: string; path: string };
  /** Smaller print under everything. */
  footer?: string;
}

type Env = Record<string, string | undefined>;

export function emailSettings(env: Env = process.env) {
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASSWORD?.trim();
  if (!user || !pass) return null;
  const host = env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(env.SMTP_PORT) || 465;
  // Google shows app passwords in groups of four; the spaces are not part of it.
  const password = host === "smtp.gmail.com" ? pass.replace(/\s+/g, "") : pass;
  return { host, port, user, password, from: env.EMAIL_FROM?.trim() || `Heritage <${user}>` };
}

export function emailEnabled() {
  return emailSettings() !== null;
}

/** The site's own address, for links in emails. Never taken from the request, which a visitor can forge. */
export function siteUrl(env: Env = process.env) {
  const raw = env.APP_URL?.trim() || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return raw.replace(/\/+$/, "");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderEmail(e: Email, base = siteUrl()) {
  const url = e.action ? base + e.action.path : null;
  const text = [...e.paragraphs, ...(url ? [`${e.action!.label}: ${url}`] : []), ...(e.footer ? ["--", e.footer] : [])].join("\n\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6f2;font-family:Inter,Helvetica,Arial,sans-serif;color:#1d2420">
<div style="max-width:480px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #e2e6df;border-radius:14px">
<p style="margin:0 0 20px;font-family:Georgia,serif;font-size:22px;font-weight:600;color:#123c2b">Heritage</p>
${e.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.5">${esc(p)}</p>`).join("\n")}
${url ? `<p style="margin:22px 0"><a href="${esc(url)}" style="display:inline-block;padding:11px 18px;border-radius:10px;background:#2f6b4f;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${esc(e.action!.label)}</a></p>
<p style="margin:0 0 14px;font-size:12px;line-height:1.5;color:#66706a">Or open this link: <a href="${esc(url)}" style="color:#2f6b4f;word-break:break-all">${esc(url)}</a></p>` : ""}
${e.footer ? `<p style="margin:20px 0 0;padding-top:14px;border-top:1px solid #e2e6df;font-size:12px;line-height:1.5;color:#66706a">${esc(e.footer)}</p>` : ""}
</div></body></html>`;
  return { text, html };
}

let transport: Transporter | null = null;

/** Send one email. Throws if email is not set up or the mail server refuses it. */
export async function sendEmail(e: Email) {
  const s = emailSettings();
  if (!s) throw new Error("Email is not set up.");
  transport ??= nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.port === 465,
    // Anything but a local test server must be encrypted.
    requireTLS: s.port !== 465 && !["localhost", "127.0.0.1"].includes(s.host),
    auth: { user: s.user, pass: s.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  const { text, html } = renderEmail(e);
  // The address is passed as an object so it can't be read as a list of several.
  await transport.sendMail({ from: s.from, to: { name: "", address: e.to }, subject: e.subject.replace(/[\r\n]+/g, " "), text, html });
}

/** Send, but only log a failure: for emails nobody is waiting on. Returns whether it went. */
export async function trySendEmail(e: Email) {
  if (!emailEnabled()) return false;
  try {
    await sendEmail(e);
    return true;
  } catch (err) {
    console.error("Email failed:", e.subject, err instanceof Error ? err.message : err);
    return false;
  }
}
