// After the app opens (iPhone reloads it often), the phone can't play the ring until one tap. The whole screen asks for
// that tap (owner, Dec 14), so an order is never shown without sound; the tap rings for any order that came before it.
import { ringCopy } from "./copy";
import { armFromTap } from "./store";

export function TapGate({ locale, waiting }: { locale: "en" | "ar"; waiting: number }) {
  const t = ringCopy[locale];
  return (
    <button type="button" dir={locale === "ar" ? "rtl" : "ltr"} data-testid="counter-tap-gate" onClick={() => void armFromTap()}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-amber-100 p-6 text-center text-amber-950 outline-none"
      style={{ paddingTop: "max(1.5rem, env(safe-area-inset-top))", paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}>
      <span className="text-3xl font-bold leading-tight">{t.tapAnywhere}</span>
      {waiting > 0 && <span className="text-xl font-semibold">{t.waiting(waiting)}</span>}
      <span className="max-w-sm text-base">{t.tapWhy}</span>
      {/* drawn as a button so it reads as one; the whole screen takes the tap */}
      <span data-testid="counter-tap-gate-button" className="mt-2 rounded-2xl bg-amber-950 px-8 py-4 text-2xl font-bold text-white shadow-lg">{t.turnOnRing}</span>
    </button>
  );
}
