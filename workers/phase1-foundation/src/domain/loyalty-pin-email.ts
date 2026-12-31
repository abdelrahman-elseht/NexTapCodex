// Owns the PIN reset email (loyalty-pin.ts): its words in English or Arabic, the whole system's hard cap on sends, and the send
// through Cloudflare Email Service's Workers binding (env.EMAIL, never Resend). No address or code is stored or logged.
import type { D1Database } from "@cloudflare/workers-types";
import type { Env } from "../env";

/**
 * The most reset emails in any 31 days, for the whole system (not per calendar month: the billing cycle straddles months).
 * Money (Cloudflare Email Service, Workers Paid): 3,000 a month are included, then $0.35 per 1,000, so 8,000 cost at most
 * about $1.75 a month.
 */
export const EMAIL_CAP = 8_000;
const DAY = 86_400_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** 31 days back and today: every span of 31 × 24 hours lies inside these calendar days. */
const SENT_SQL = "(SELECT COALESCE(SUM(sent),0) FROM loyalty_email_days WHERE day>=?2)";

export async function emailCapReached(db: D1Database, now: Date): Promise<boolean> {
  const row = await db.prepare("SELECT COALESCE(SUM(sent),0) AS n FROM loyalty_email_days WHERE day>=?").bind(dayOf(now.getTime() - 31 * DAY)).first<{ n: number }>();
  return (row?.n ?? 0) >= EMAIL_CAP;
}

/** Takes one of the cap's sends before the email goes out, in one statement, so sends at once never pass the cap. */
export async function reserveEmail(db: D1Database, now: Date): Promise<boolean> {
  return !!await db.prepare(`INSERT INTO loyalty_email_days (day,sent) SELECT ?1,1 WHERE ${SENT_SQL}<?3
    ON CONFLICT(day) DO UPDATE SET sent=sent+1 RETURNING sent`).bind(dayOf(now.getTime()), dayOf(now.getTime() - 31 * DAY), EMAIL_CAP).first();
}

const html = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function renderPinResetEmail(input: { code: string; cafe: string; minutes: number; locale: "en" | "ar" }): { subject: string; html: string; text: string } {
  const ar = input.locale === "ar";
  const heading = ar ? `رمز تغيير الرقم السري للهدايا في ${input.cafe}` : `Your gift PIN code for ${input.cafe}`;
  const expiry = ar ? `يعمل الرمز لمدة ${input.minutes} دقائق ولمرة واحدة.` : `It works once, for ${input.minutes} minutes.`;
  const footer = ar ? "لا تعطِ الرمز لأحد، ولا للعاملين في المكان. إن لم تطلبه فتجاهل الرسالة." : "Do not give it to anyone, staff included. If you did not ask for it, ignore this email.";
  return {
    subject: `${heading}: ${input.code}`.replace(/[\r\n]+/g, " "),
    text: [heading, "", input.code, "", expiry, footer].join("\n"),
    html: `<!doctype html><html lang="${input.locale}" dir="${ar ? "rtl" : "ltr"}"><body style="font-family:Arial,sans-serif;text-align:center"><h2>${html(heading)}</h2>`
      + `<p style="font-size:32px;letter-spacing:6px" dir="ltr">${input.code}</p><p>${html(expiry)}</p><p style="color:#666">${html(footer)}</p></body></html>`,
  };
}

/** The sender and the binding, when both are configured. */
export const mailSetup = (env: Pick<Env, "EMAIL" | "LOYALTY_EMAIL_FROM">) => env.EMAIL && env.LOYALTY_EMAIL_FROM ? { binding: env.EMAIL, from: env.LOYALTY_EMAIL_FROM } : null;

/** Sends the code. A failure (E_DAILY_LIMIT_EXCEEDED too) is logged by its code only: the message may name the address. */
export async function sendPinResetEmail(mail: NonNullable<ReturnType<typeof mailSetup>>, to: string, content: ReturnType<typeof renderPinResetEmail>): Promise<void> {
  try {
    await mail.binding.send({ to, from: mail.from, ...content });
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    console.error("loyalty_pin_email_failed", typeof code === "string" && /^E_[A-Z_]{1,60}$/.test(code) ? code : "unknown");
  }
}
