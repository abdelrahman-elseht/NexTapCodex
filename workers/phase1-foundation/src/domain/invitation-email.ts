// Owns the invitation email's words and markup: subject, HTML and plain text, in English or Arabic.
// Excludes sending (invitation-delivery.ts owns the outbox and the Resend call) and the sign-in code email
// (sign-in-code-email.ts, sent by security/owner-sign-in.ts in the same look).

export type InvitationEmailLocale = "en" | "ar";

export interface InvitationEmailInput {
  /** The accept link; the token in it is the invitation itself. */
  url: string;
  recipientEmail: string;
  /** ISO time the link stops working. */
  expiresAt: string;
  /** The café's name, when it could be read; the email still works without it. */
  businessName?: string | null;
  /** Who sent the invitation: a co-owner's email, or null when the NexTap team did. */
  inviterEmail?: string | null;
  /** owner manages the café; staff joins its team. */
  membershipKind?: "owner" | "staff" | null;
  locale?: InvitationEmailLocale;
}

export interface InvitationEmail {
  subject: string;
  html: string;
  text: string;
}

const BRAND = "NexTap";

/** Builds the invitation email. Every value that came from storage is escaped in the HTML. */
export function renderInvitationEmail(input: InvitationEmailInput): InvitationEmail {
  const ar = input.locale === "ar";
  const cafe = input.businessName?.replace(/\p{Cc}+/gu, " ").trim() || null;
  const owner = input.membershipKind !== "staff";
  const inviter = input.inviterEmail?.replace(/\p{Cc}+/gu, "").trim() || null;
  const expires = formatExpiry(input.expiresAt, ar);
  const copy = ar ? {
    subject: cafe ? (owner ? `دعوة لإدارة ${cafe} على ${BRAND}` : `دعوة للانضمام إلى فريق ${cafe} على ${BRAND}`) : `دعوتك إلى ${BRAND}`,
    heading: cafe ? (owner ? `أنت مدعو لإدارة ${cafe}` : `أنت مدعو للانضمام إلى فريق ${cafe}`) : `أنت مدعو إلى ${BRAND}`,
    from: inviter ? `أرسل ${inviter} هذه الدعوة.` : `أرسل فريق ${BRAND} هذه الدعوة.`,
    what: owner
      ? `بعد القبول يمكنك تعديل صفحة ${cafe ?? "نشاطك"} وقائمتها وعروضها من تطبيق ${BRAND}.`
      : `بعد القبول ستصل إلى أدوات ${cafe ?? "النشاط"} في ${BRAND} حسب دورك.`,
    steps: `اضغط الزر، ثم سجّل الدخول بهذا البريد (${input.recipientEmail}). ستصلك رسالة ثانية فيها رمز دخول لمرة واحدة.`,
    button: "قبول الدعوة",
    expiry: expires ? `تنتهي صلاحية هذه الدعوة في ${expires}.` : "",
    fallback: "إذا لم يعمل الزر، انسخ هذا الرابط في المتصفح:",
    footer: `وصلتك هذه الرسالة لأن أحدًا دعا ${input.recipientEmail} إلى ${BRAND}. إن لم تكن تتوقعها فتجاهلها، فلن يحصل أحد على أي صلاحية ما لم تقبلها.`,
  } : {
    subject: cafe ? (owner ? `You're invited to manage ${cafe} on ${BRAND}` : `You're invited to join ${cafe} on ${BRAND}`) : `Your ${BRAND} invitation`,
    heading: cafe ? (owner ? `You're invited to manage ${cafe}` : `You're invited to join the ${cafe} team`) : `You're invited to ${BRAND}`,
    from: inviter ? `${inviter} sent you this invitation.` : `The ${BRAND} team sent you this invitation.`,
    what: owner
      ? `Once you accept, you can update ${cafe ? `${cafe}'s` : "your"} page, menu and offers in the ${BRAND} app.`
      : `Once you accept, you get ${cafe ? `${cafe}'s` : "the"} ${BRAND} tools for your role.`,
    steps: `Tap the button, then sign in with this email address (${input.recipientEmail}). A second email brings your one-time sign-in code.`,
    button: "Accept invitation",
    expiry: expires ? `This invitation expires on ${expires}.` : "",
    fallback: "If the button doesn't work, copy this link into your browser:",
    footer: `You got this email because someone invited ${input.recipientEmail} to ${BRAND}. If you weren't expecting it, you can ignore it. Nobody gets access unless you accept.`,
  };

  const text = [
    copy.heading, "", copy.from, copy.what, "", copy.steps, "", `${copy.button}: ${input.url}`,
    ...(copy.expiry ? ["", copy.expiry] : []), "", "--", copy.footer, BRAND,
  ].join("\n");

  const dir = ar ? "rtl" : "ltr";
  const align = ar ? "right" : "left";
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Tahoma,Arial,sans-serif";
  const p = (value: string, style = "") =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#3f3f46;${style}">${escapeHtml(value)}</p>`;
  const url = escapeHtml(input.url);
  const html = `<!DOCTYPE html>
<html lang="${ar ? "ar" : "en"}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(copy.subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(`${copy.from} ${copy.expiry}`.trim())}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="max-width:480px;background:#ffffff;border-radius:16px;font-family:${font};text-align:${align};">
<tr><td style="padding:28px 32px 0;font-size:18px;font-weight:700;letter-spacing:0.2px;color:#7a1f2b;">${BRAND}</td></tr>
<tr><td style="padding:20px 32px 8px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;color:#18181b;">${escapeHtml(copy.heading)}</h1>
${p(copy.from)}
${p(copy.what)}
${p(copy.steps)}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td style="border-radius:10px;background:#7a1f2b;">
<a href="${url}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(copy.button)}</a>
</td></tr></table>
${copy.expiry ? p(copy.expiry, "font-size:14px;line-height:20px;color:#71717a;") : ""}
${p(copy.fallback, "font-size:13px;line-height:20px;color:#71717a;margin-bottom:4px;")}
<p style="margin:0 0 24px;font-size:13px;line-height:20px;word-break:break-all;" dir="ltr"><a href="${url}" style="color:#7a1f2b;">${url}</a></p>
</td></tr>
<tr><td style="padding:16px 32px 28px;border-top:1px solid #e4e4e7;font-size:12px;line-height:18px;color:#a1a1aa;">${escapeHtml(copy.footer)}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
  return { subject: copy.subject, html, text };
}

/** "20 December 2026" (or its Arabic form) in UTC; empty when the time is not a valid date. */
function formatExpiry(value: string, ar: boolean): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "";
  return new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(time));
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("\"", "&quot;").replaceAll("'", "&#39;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
