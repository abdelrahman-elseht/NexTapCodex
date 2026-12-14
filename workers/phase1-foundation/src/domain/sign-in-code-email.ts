// Owns the owner sign-in code email's words and markup: subject, HTML and plain text, in English or Arabic, in the same
// look as the invitation email (invitation-email.ts). Excludes making, storing and checking the code and the Resend call
// (security/owner-sign-in.ts).

export type SignInCodeEmailLocale = "en" | "ar";

export interface SignInCodeEmailInput {
  /** The 6-digit code. */
  code: string;
  recipientEmail: string;
  /** Minutes the code works for. */
  minutes: number;
  locale?: SignInCodeEmailLocale;
}

export interface SignInCodeEmail {
  subject: string;
  html: string;
  text: string;
}

const BRAND = "NexTap";

/** Builds the sign-in code email. The code is digits only; the address is escaped in the HTML. */
export function renderSignInCodeEmail(input: SignInCodeEmailInput): SignInCodeEmail {
  if (!/^\d{6}$/.test(input.code)) throw new Error("sign_in_code_invalid");
  const ar = input.locale === "ar";
  const copy = ar ? {
    subject: `رمز الدخول إلى ${BRAND}: ${input.code}`,
    heading: `رمز الدخول إلى ${BRAND}`,
    intro: `اكتب هذا الرمز في تطبيق ${BRAND} لتسجيل الدخول بالبريد ${input.recipientEmail}.`,
    expiry: `يعمل الرمز لمدة ${input.minutes} دقائق ولمرة واحدة فقط.`,
    footer: `إن لم تطلب هذا الرمز فتجاهل الرسالة، فلن يدخل أحد إلى حسابك من دونه. لا تشارك الرمز مع أحد، فلن يطلبه منك فريق ${BRAND} أبدًا.`,
  } : {
    subject: `Your ${BRAND} sign-in code: ${input.code}`,
    heading: `Your ${BRAND} sign-in code`,
    intro: `Type this code in the ${BRAND} app to sign in as ${input.recipientEmail}.`,
    expiry: `It works once, for the next ${input.minutes} minutes.`,
    footer: `If you didn't ask for this code, ignore this email: nobody can sign in without it. Never share the code; the ${BRAND} team will never ask you for it.`,
  };

  const text = [copy.heading, "", copy.intro, "", input.code, "", copy.expiry, "", "--", copy.footer, BRAND].join("\n");

  const dir = ar ? "rtl" : "ltr";
  const align = ar ? "right" : "left";
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Tahoma,Arial,sans-serif";
  const p = (value: string, style = "") =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#3f3f46;${style}">${escapeHtml(value)}</p>`;
  const html = `<!DOCTYPE html>
<html lang="${ar ? "ar" : "en"}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(copy.subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(copy.expiry)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="max-width:480px;background:#ffffff;border-radius:16px;font-family:${font};text-align:${align};">
<tr><td style="padding:28px 32px 0;font-size:18px;font-weight:700;letter-spacing:0.2px;color:#7a1f2b;">${BRAND}</td></tr>
<tr><td style="padding:20px 32px 8px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;color:#18181b;">${escapeHtml(copy.heading)}</h1>
${p(copy.intro)}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td dir="ltr" style="border-radius:10px;background:#f7ecee;border:1px solid #e9cfd4;padding:14px 24px;font-family:'SF Mono',Menlo,Consolas,monospace;font-size:32px;line-height:40px;font-weight:700;letter-spacing:8px;color:#7a1f2b;">${input.code}</td></tr></table>
${p(copy.expiry, "font-size:14px;line-height:20px;color:#71717a;")}
</td></tr>
<tr><td style="padding:16px 32px 28px;border-top:1px solid #e4e4e7;font-size:12px;line-height:18px;color:#a1a1aa;">${escapeHtml(copy.footer)}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
  return { subject: copy.subject, html, text };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("\"", "&quot;").replaceAll("'", "&#39;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
