// Owns the owner sign-in screen: the owner types their email, NexTap emails a 6-digit code (Worker
// routes/owner-sign-in.ts), and the right code signs this phone in for 30 days. Shown by the shell (workspace.tsx) whenever
// the Worker says the app is signed out: alone when no page was open yet, otherwise over it (signed-out-cover.tsx). Words in English and Arabic; the page direction follows the language.
import { useEffect, useState, type FormEvent } from "react";
import { MailCheck } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Input } from "@/apps/shared/components/ui/input";
import { plainDigits } from "../number-text";

type Locale = "en" | "ar";

const words = {
  en: {
    title: "Sign in to NexTap", emailLabel: "Your email", emailHelp: "Use the email address your invitation was sent to.",
    sendCode: "Email me a code", sending: "Sending…", codeTitle: "Check your email",
    codeSent: (email: string) => `If ${email} has a NexTap account, a 6-digit code is on its way. It works for 10 minutes.`,
    codeLabel: "Sign-in code", signIn: "Sign in", checking: "Checking…", resend: "Send a new code",
    resendIn: (seconds: number) => `Send a new code in ${seconds} s`, otherEmail: "Use another email",
    switchLanguage: "العربية",
    againTitle: "Sign in to continue", againBody: "You were signed out. What you typed is still here.",
    againHelp: "A different email starts the page fresh.",
    errors: {
      email_invalid: "That doesn't look like an email address.", code_wrong: (left: number) => `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`,
      code_expired: "This code has expired or was used too many times. Send a new code.",
      code_recently_sent: "A code was sent less than a minute ago. Wait a moment, then send a new one.",
      code_send_limit: "Too many codes were sent to this email in the last hour. Try again later.",
      rate_limited: "Too many tries from this network. Wait a minute, then try again.",
      sign_in_email_unavailable: "We couldn't send the email just now. Try again in a minute.",
      offline: "We couldn't reach NexTap. Check your connection and try again.",
    },
  },
  ar: {
    title: "تسجيل الدخول إلى NexTap", emailLabel: "بريدك الإلكتروني", emailHelp: "استخدم البريد الذي وصلتك عليه الدعوة.",
    sendCode: "أرسل لي رمزًا", sending: "جارٍ الإرسال…", codeTitle: "افتح بريدك",
    codeSent: (email: string) => `إذا كان للبريد ${email} حساب في NexTap فسيصله رمز من 6 أرقام. يعمل الرمز لمدة 10 دقائق.`,
    codeLabel: "رمز الدخول", signIn: "تسجيل الدخول", checking: "جارٍ التحقق…", resend: "أرسل رمزًا جديدًا",
    resendIn: (seconds: number) => `يمكنك طلب رمز جديد بعد ${seconds} ث`, otherEmail: "استخدم بريدًا آخر",
    switchLanguage: "English",
    againTitle: "سجّل الدخول للمتابعة", againBody: "تم تسجيل خروجك. ما كتبته ما زال محفوظًا هنا.",
    againHelp: "بريد إلكتروني آخر يبدأ الصفحة من جديد.",
    errors: {
      email_invalid: "هذا لا يبدو عنوان بريد إلكتروني.", code_wrong: (left: number) => `الرمز غير صحيح. بقيت ${left} ${left === 1 ? "محاولة" : "محاولات"}.`,
      code_expired: "انتهت صلاحية الرمز أو استُخدم عددًا كبيرًا من المرات. اطلب رمزًا جديدًا.",
      code_recently_sent: "أُرسل رمز منذ أقل من دقيقة. انتظر قليلًا ثم اطلب رمزًا جديدًا.",
      code_send_limit: "أُرسلت رموز كثيرة إلى هذا البريد خلال الساعة الماضية. حاول لاحقًا.",
      rate_limited: "محاولات كثيرة من هذه الشبكة. انتظر دقيقة ثم حاول مجددًا.",
      sign_in_email_unavailable: "تعذر إرسال البريد الآن. حاول بعد دقيقة.",
      offline: "تعذر الوصول إلى NexTap. تحقق من الاتصال وحاول مجددًا.",
    },
  },
} as const;

async function post(path: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const response = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  return { ok: response.ok, data };
}

type Props = {
  locale: Locale; setLocale: (locale: Locale) => void;
  /** Gets the email the Worker signed in. */
  onSignedIn: (email: unknown) => void;
  /** Set when the screen covers a page that was open (signed-out-cover.tsx): whose page it is. */
  againAs?: string;
};

export default function OwnerSignIn({ locale, setLocale, onSignedIn, againAs }: Props) {
  const t = words[locale];
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(againAs ?? "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (waitUntil <= now) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [waitUntil, now]);
  const waitSeconds = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  function errorText(data: Record<string, unknown>): string {
    const key = typeof data.error === "string" ? data.error : "offline";
    if (key === "code_wrong") return t.errors.code_wrong(typeof data.triesLeft === "number" ? data.triesLeft : 0);
    return key in t.errors && key !== "code_wrong" ? t.errors[key as Exclude<keyof typeof t.errors, "code_wrong">] : t.errors.offline;
  }

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { ok, data } = await post("/owner/sign-in/code", { email: email.trim(), locale });
      const retry = typeof data.retryAfterSeconds === "number" ? data.retryAfterSeconds : typeof data.resendAfterSeconds === "number" ? data.resendAfterSeconds : 0;
      if (retry) { setWaitUntil(Date.now() + retry * 1000); setNow(Date.now()); }
      if (ok) {
        setStep("code");
        setCode(typeof data.devCode === "string" ? data.devCode : "");
      } else {
        setError(errorText(data));
        if (data.error === "code_recently_sent") setStep("code");
      }
    } catch {
      setError(t.errors.offline);
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { ok, data } = await post("/owner/sign-in/verify", { email: email.trim(), code: plainDigits(code).replace(/\D/g, "") });
      if (ok) onSignedIn(data.email);
      else setError(errorText(data));
    } catch {
      setError(t.errors.offline);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto grid min-h-svh max-w-md content-center gap-6 p-4" data-testid="owner-sign-in">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground" aria-hidden="true">N</span>
          NexTap Owner
        </span>
        <Button type="button" variant="outline" onClick={() => setLocale(locale === "en" ? "ar" : "en")} lang={locale === "en" ? "ar" : "en"}>
          {t.switchLanguage}
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {step === "code" && <MailCheck aria-hidden="true" />}
            {step !== "email" ? t.codeTitle : againAs ? t.againTitle : t.title}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {step === "email" ? (
            <form className="grid gap-3" onSubmit={(event) => void sendCode(event)}>
              {againAs && <p className="text-base">{t.againBody}</p>}
              <label className="grid gap-1 text-sm font-medium">
                {t.emailLabel}
                <Input type="email" inputMode="email" autoComplete="email" dir="ltr" required value={email}
                  onChange={(event) => setEmail(event.target.value)} />
              </label>
              <p className="text-sm text-muted-foreground">{againAs ? t.againHelp : t.emailHelp}</p>
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
              <Button type="submit" size="touch" disabled={busy || !email.trim()}>{busy ? t.sending : t.sendCode}</Button>
            </form>
          ) : (
            <form className="grid gap-3" onSubmit={(event) => void verify(event)}>
              <p className="text-sm text-muted-foreground">{t.codeSent(email.trim())}</p>
              <label className="grid gap-1 text-sm font-medium">
                {t.codeLabel}
                <Input inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={12} required value={code}
                  className="text-center text-2xl tracking-[0.4em]" onChange={(event) => setCode(event.target.value)} />
              </label>
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
              <Button type="submit" size="touch" disabled={busy || plainDigits(code).replace(/\D/g, "").length !== 6}>
                {busy ? t.checking : t.signIn}
              </Button>
              <Button type="button" variant="outline" disabled={busy || waitSeconds > 0} onClick={() => void sendCode()}>
                {waitSeconds > 0 ? t.resendIn(waitSeconds) : t.resend}
              </Button>
              <Button type="button" variant="ghost" disabled={busy}
                onClick={() => { setStep("email"); setCode(""); setError(""); }}>
                {t.otherEmail}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
