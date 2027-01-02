// Owns "Your account" (G-3, docs/specs/ui-refactor/TEAM_SIGNIN_SCREEN.md): the person's name, which saves by itself with
// Undo, the email they sign in with (no screen changes it), signing out their other phones, and signing out of this one.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, LogOut, MessageCircle, Pencil } from "lucide-react";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { SheetTitle } from "@/apps/shared/components/ui/sheet";
import { LoadingState } from "@/apps/shared/data-state";
import { cn } from "@/apps/shared/utils";
import { ownerRequest, ownerRequestErrorCode } from "../api";
import { contactUrl } from "../contact";
import { useSignOut } from "../sign-out/use-sign-out";
import { pathFor, textLink, TourButton } from "../ui";
import type { ContextProps, Me } from "../types";
import { BottomSheet } from "./catalog/sheet-parts";

const words = {
  en: {
    back: "Back", title: "Your account", name: "Your name", saved: "Saved", undo: "Undo", retry: "Try again",
    letters: "Use letters only, up to 60.", offline: "Not saved. Check your connection.",
    email: "Email you sign in with", another: "To use another email, message NexTap.", message: "Message NexTap",
    lost: "Lost a phone?", lostHint: "Sign out your other phones",
    ask: "Sign out your other phones?",
    who: ["Every other phone and computer signed in with ", " is signed out. This phone stays in."] as const,
    cashiers: "Your cashier phones are signed out too. Sign in on each one again.",
    rings: "A phone that gets order alerts keeps getting them. Remove it in Pager devices.", pagers: "Open Pager devices",
    others: "Sign out the others", signing: "Signing out…", cancel: "Cancel", done: "Only this phone is signed in now.",
    failed: "That did not work. Check your connection and try again.",
    out: "Sign out of this phone",
    cleared: "When those phones next open NexTap, guest details are removed from them, including orders older than 45 days saved only there.",
  },
  ar: {
    back: "رجوع", title: "حسابك", name: "اسمك", saved: "تم الحفظ", undo: "تراجع", retry: "حاول مرة أخرى",
    letters: "استخدم الحروف فقط، بحد أقصى 60 حرفًا.", offline: "لم يتم الحفظ. تحقق من الاتصال.",
    email: "البريد الذي تسجّل به الدخول", another: "لاستخدام بريد آخر، راسل NexTap.", message: "راسل NexTap",
    lost: "فقدت هاتفًا؟", lostHint: "سجّل الخروج من هواتفك الأخرى",
    ask: "تسجيل الخروج من هواتفك الأخرى؟",
    who: ["سيخرج كل هاتف وكمبيوتر آخر مسجّل بالبريد ", ". يبقى هذا الهاتف."] as const,
    cashiers: "ستخرج هواتف الكاشير أيضًا. سجّل الدخول على كل منها من جديد.",
    rings: "الهاتف الذي تصله تنبيهات الطلبات ستظل تصله. أزله من «أجهزة الاستدعاء».", pagers: "فتح أجهزة الاستدعاء",
    others: "إخراج الأخرى", signing: "جارٍ تسجيل الخروج…", cancel: "إلغاء", done: "هذا الهاتف فقط هو المسجّل الآن.",
    failed: "لم ينجح ذلك. تحقق من الاتصال وحاول مرة أخرى.",
    out: "تسجيل الخروج من هذا الهاتف",
    cleared: "عند فتح NexTap على تلك الهواتف تُمسح منها بيانات العملاء، ومنها الطلبات الأقدم من 45 يومًا المحفوظة عليها فقط.",
  },
} as const;

type NameState = { kind: "idle" | "saved" } | { kind: "saved"; before: string } | { kind: "failed"; why: "letters" | "offline" };

export const tidyName = (value: string) => value.replace(/\s+/g, " ").trim();

function NameBox({ locale, name, onName }: { locale: "en" | "ar"; name: string | null; onName: (name: string) => void }) {
  const t = words[locale];
  const [text, setText] = useState(name ?? "");
  const [state, setState] = useState<NameState>({ kind: "idle" });
  // What the server holds, what is in the box, and the save in flight: saves go one after another.
  const stored = useRef(name), typed = useRef(text), queue = useRef<Promise<void>>(Promise.resolve());
  typed.current = text;

  const save = (value: string, undoable: boolean) => {
    queue.current = queue.current.then(async () => {
      const next = tidyName(value), before = stored.current;
      if (!next || next === before) return;
      try {
        const { displayName } = await ownerRequest<{ displayName: string }>("/owner/profile-name",
          { method: "PUT", body: JSON.stringify({ displayName: next }), keepalive: true });
        stored.current = displayName;
        onName(displayName);
        setText((now) => tidyName(now) === next ? displayName : now);
        setState(undoable && before ? { kind: "saved", before } : { kind: "saved" });
      } catch (error) {
        setState({ kind: "failed", why: ownerRequestErrorCode(error) === "invalid_display_name" ? "letters" : "offline" });
      }
    });
  };
  // Leaving the screen or closing the app saves what is in the box, as leaving the box does.
  const flush = useRef(() => undefined as void);
  flush.current = () => save(typed.current, true);
  useEffect(() => {
    const leave = () => flush.current();
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, []);

  return (
    <div className="grid gap-2">
      <label htmlFor="account-name" className="text-sm font-semibold">{t.name}</label>
      <div data-help="tour.account.name" className="relative">
        <Input id="account-name" dir="auto" autoComplete="name" maxLength={60} value={text} className={cn("h-13 text-base font-semibold", locale === "ar" ? "pl-11 text-right" : "pr-11 text-left")}
          aria-invalid={state.kind === "failed" && state.why === "letters" ? true : undefined}
          onChange={(event) => { setText(event.target.value); setState({ kind: "idle" }); }}
          onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
          onBlur={() => { if (!tidyName(text)) setText(stored.current ?? ""); else save(text, true); }} />
        <Pencil aria-hidden="true" className="pointer-events-none absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      </div>
      <div aria-live="polite" className="flex min-h-6 flex-wrap items-center gap-x-3 text-sm">
        {state.kind === "saved" && <>
          <span>{t.saved}</span>
          {"before" in state && <button type="button" className={cn(textLink, "font-semibold underline underline-offset-4")}
            onClick={() => { setText(state.before); save(state.before, false); }}>{t.undo}</button>}
        </>}
        {state.kind === "failed" && <>
          <span className="text-destructive">{state.why === "letters" ? t.letters : t.offline}</span>
          {state.why === "offline" && <button type="button" className={cn(textLink, "font-semibold underline underline-offset-4")}
            onClick={() => save(text, true)}>{t.retry}</button>}
        </>}
      </div>
    </div>
  );
}

/** The question before the other phones are signed out. `cashiers`: the person owns a business, so cashier phones may run
 *  on this sign-in. `pagers`: where connected order phones are removed; signing out does not stop them ringing. */
export function OtherPhonesSheet({ locale, email, cashiers, pagers, onClose, onDone }: {
  locale: "en" | "ar"; email: string; cashiers: boolean; pagers: string | null; onClose: () => void; onDone: () => void;
}) {
  const t = words[locale];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const signOut = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await ownerRequest("/owner/sign-out-others", { method: "POST" });
      onDone();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <div className="grid max-h-[92dvh] gap-3 overflow-y-auto px-4 pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <SheetTitle className="text-xl font-semibold">{t.ask}</SheetTitle>
        <p className="text-sm">{t.who[0]}<bdi dir="ltr" className="[overflow-wrap:anywhere]">{email}</bdi>{t.who[1]}</p>
        <div className="grid gap-2 rounded-xl bg-muted p-3.5 text-sm">
          <p>{t.cleared}</p>
          {cashiers && <p>{t.cashiers}</p>}
          {pagers && <>
            <p>{t.rings}</p>
            <Link to={pagers} className={cn(textLink, "font-semibold underline underline-offset-4")}>{t.pagers}</Link>
          </>}
        </div>
        {failed && <p role="alert" className="text-sm text-destructive">{t.failed}</p>}
        <Button type="button" size="touch-lg" className="w-full text-base" disabled={busy} onClick={() => void signOut()}>{busy ? t.signing : t.others}</Button>
        <Button type="button" variant="secondary" size="touch-lg" className="w-full text-base" onClick={onClose}>{t.cancel}</Button>
      </div>
    </BottomSheet>
  );
}

export default function Account({ businessId, pageId, locale, me, onName, cashiers, pagers }: ContextProps & {
  me: Me | null; onName: (name: string) => void; cashiers: boolean; pagers: string | null;
}) {
  const t = words[locale];
  const ar = locale === "ar";
  const Back = ar ? ChevronRight : ChevronLeft, Forward = ar ? ChevronLeft : ChevronRight;
  const [asking, setAsking] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const leave = useSignOut(locale);
  return (
    <div data-testid="owner-main" data-page="owner-account" className="mx-auto grid w-full max-w-lg gap-5">
      <div className="flex items-center gap-3">
        <Link to={pathFor(businessId, pageId, "more")} aria-label={t.back} className={buttonVariants({ variant: "secondary", size: "touch-icon" })}>
          <Back aria-hidden="true" className="size-5" />
        </Link>
        <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
        {me && <TourButton sub="account" />}
      </div>
      {!me ? <LoadingState /> : <>
        <NameBox locale={locale} name={me.name} onName={onName} />
        <div data-help="tour.account.email" className="grid justify-items-start gap-1">
          <p className="text-sm font-semibold">{t.email}</p>
          <p className="max-w-full text-base font-semibold [overflow-wrap:anywhere]"><bdi dir="ltr">{me.email}</bdi></p>
          <p className="text-sm text-muted-foreground">{t.another}</p>
          <a href={contactUrl("help", locale)} target="_blank" rel="noreferrer" className={cn(textLink, "inline-flex items-center gap-2 font-semibold")}>
            <MessageCircle aria-hidden="true" className="size-5" />{t.message}
          </a>
        </div>
        <button type="button" data-help="tour.account.lost" onClick={() => { setSignedOut(false); setAsking(true); }}
          className="flex min-h-16 w-full items-center justify-between gap-3 border-y py-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted">
          <span><span className="block text-base font-semibold">{t.lost}</span><span className="block text-sm text-muted-foreground">{t.lostHint}</span></span>
          <Forward aria-hidden="true" className="size-5 shrink-0" />
        </button>
        <p aria-live="polite" className={signedOut ? "text-sm font-semibold" : "sr-only"}>{signedOut ? t.done : ""}</p>
        <Button type="button" variant="secondary" size="touch-lg" data-help="tour.account.out" className="w-full text-base" disabled={leave.busy} onClick={leave.signOut}>
          <LogOut aria-hidden="true" className="rtl:rotate-180" />{t.out}
        </Button>
        {leave.sheet}
        {asking && <OtherPhonesSheet locale={locale} email={me.email} cashiers={cashiers} pagers={pagers}
          onClose={() => setAsking(false)} onDone={() => { setAsking(false); setSignedOut(true); }} />}
      </>}
    </div>
  );
}
