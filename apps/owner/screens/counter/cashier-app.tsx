// Owns the screen a phone in cashier mode shows instead of the owner app: what stands before work (loading, another
// account's phone, cashier sign-in by PIN, leaving cashier mode with a manager's PIN; sign-in.tsx). A signed-in person
// gets cashier-work.tsx: Orders (orders/), Stamps (stamps-page.tsx) and More (more-page.tsx), with Help for this phone
// (screens/help/counter.tsx, at /owner/help) over them. Rules live in the Worker (domain/loyalty.ts, domain/counter.ts);
// requests in counter-api.ts. Loaded only on a phone in cashier mode.
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { setCounterPhone } from "../../counter-mode";
import { showCafe } from "../../order-history/safety";
import { CashierWork } from "./cashier-work";
import { counterBase, counterCall, type Answer, type CounterState, type Lock } from "./counter-api";
import { CashierHeader } from "./header";
import { answers } from "./orders/answers";
import { problem } from "./problem";
import { LeavePanel, SignInPanel } from "./sign-in";

type Props = { locale: "en" | "ar"; setLocale: (value: "en" | "ar") => void; onLeave: () => void };

export default function CashierApp({ locale, setLocale, onLeave }: Props) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [lock, setLock] = useState<Lock | null>(null);
  const [state, setState] = useState<CounterState | null>(null);
  const [loadError, setLoadError] = useState<Answer<unknown> | null>(null);
  const [leaving, setLeaving] = useState(false);
  const location = useLocation();
  // The Help address: /owner/help, or /owner/help/<topic>. An order's notification goes elsewhere, so it closes Help.
  const help = /\/help(?:\/([\w-]*))?\/?$/.exec(location.pathname);
  // Who was signed in, until they choose to leave: a sign-in that ended some other way is explained above the names.
  const who = useRef<{ id: string; name: string } | null>(null);
  if (state?.signedIn) who.current = state.signedIn;
  const signedOut = (chosen?: boolean) => { if (chosen) who.current = null; void load(); };

  const load = useCallback(async () => {
    setLoadError(null);
    const found = await counterCall<Lock>("/owner/counter");
    if (!found.ok) { setLoadError(found); return; }
    if (!found.data.locked) { setCounterPhone(false); onLeave(); return; }
    setLock(found.data);
    if (found.data.otherAccount) return;
    const answer = await counterCall<CounterState>(counterBase(found.data) + "/state");
    if (answer.ok) setState(answer.data); else setLoadError(answer);
  }, [onLeave]);
  useEffect(() => { void load(); }, [load]);

  if (lock?.locked && !lock.otherAccount) showCafe(lock.pageId);
  const ready = lock?.locked && !lock.otherAccount && state ? lock : null;
  // Help comes before a failed reload: its pages are on the phone already, so they stay readable offline.
  const work = ready && state!.signedIn && !leaving && (!loadError || help);

  let body: React.ReactNode = null;
  if (loadError) {
    body = <div className="grid gap-3"><p role="alert" className="text-sm">{problem(loadError, ar, "")}</p><Button type="button" size="touch" onClick={() => void load()}>{tr("Try again", "حاول مرة أخرى")}</Button></div>;
  } else if (lock?.locked && lock.otherAccount) {
    body = <p className="text-sm">{tr("This phone is in cashier mode for another account. Sign in with that account, or turn cashier mode off from the owner's phone.",
      "هذا الهاتف في وضع الكاشير لحساب آخر. سجّل الدخول بذلك الحساب، أو أوقف وضع الكاشير من هاتف المالك.")}</p>;
  } else if (!ready) {
    body = <p className="text-sm text-muted-foreground">{tr("Loading…", "جارٍ التحميل…")}</p>;
  } else if (leaving) {
    body = <LeavePanel ar={ar} base={counterBase(ready)} managers={state!.cashiers.filter((c) => c.role === "manager")}
      onCancel={() => setLeaving(false)} onLeft={() => { setCounterPhone(false); onLeave(); }} />;
  } else if (!state!.signedIn) {
    const ended = who.current;
    body = <>
      {ended && <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm font-medium text-destructive" data-testid="sign-in-ended">
        {state!.cashiers.some((one) => one.id === ended.id) ? tr("Your sign-in ended. Sign in again.", "انتهى تسجيل دخولك. سجّل الدخول مرة أخرى.")
          : tr(`${ended.name} is turned off. Ask the owner.`, `تم إيقاف ${ended.name}. اسأل المالك.`)}
        {answers.get().failed.some((item) => item.problem === "signed_out") && <> {tr("The order was not answered.", "لم يتم الرد على الطلب.")}</>}
      </p>}
      <SignInPanel ar={ar} base={counterBase(ready)} state={state!} onSignedIn={() => void load()} onLeave={() => setLeaving(true)} />
    </>;
  }
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground" data-testid="cashier-app">
      {work ? <CashierWork ar={ar} setLocale={setLocale} lock={ready} state={state!} help={help ? help[1] ?? "" : null} onSignedOut={signedOut} onLeave={() => setLeaving(true)} />
        : <>
          <CashierHeader ar={ar} place={state?.pageTitle} label={state?.label} onState={() => undefined} />
          <main className="mx-auto grid w-full max-w-md gap-4 p-4">
            {body}
            {/* before anyone signs in the language can still be changed */}
            <Button type="button" variant="ghost" size="touch" lang={ar ? "en" : "ar"} className="justify-self-center" onClick={() => setLocale(ar ? "en" : "ar")}>{ar ? "English" : "العربية"}</Button>
          </main>
        </>}
    </div>
  );
}
