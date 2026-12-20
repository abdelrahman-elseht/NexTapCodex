// Owns the wizard's top bar: back button, saved note and language switch, the stepper, and the flip into the page's own
// template colours (logo in an accent circle, business name) once the template is confirmed.
// Excludes step content and navigation rules (onboarding-screen.tsx).
import { ChevronRight } from "lucide-react";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { OnboardingCopy } from "./copy";
import type { Locale, Step } from "./types";

type Props = {
  t: OnboardingCopy; locale: Locale; step: Step; stepper: readonly Exclude<Step, "welcome" | "done">[]; reachable: readonly Step[];
  showBack: boolean; onBack: () => void; onStep: (step: Step) => void; onToggleLocale: () => void;
  brand: { templateId: string; name: string; logoUrl: string } | null;
};

export function TopBar({ t, locale, step, stepper, reachable, showBack, onBack, onStep, onToggleLocale, brand }: Props) {
  const colours = brand ? siteTemplate(brand.templateId).colors : null;
  const currentIndex = stepper.findIndex((item) => item === step);
  const style = colours ? { backgroundColor: colours.main, color: colours.onMain } : undefined;
  return (
    <header key={brand ? "branded" : "plain"} data-branded={brand ? "true" : "false"} style={style}
      className={`ob-bar grid gap-2.5 px-4 pb-3 pt-3 ${brand ? "ob-flip" : "border-b bg-background"}`}>
      <div className="flex items-center gap-2.5">
        {showBack && (
          <button type="button" aria-label={t.back} onClick={onBack} className="flex size-11 items-center justify-center rounded-[10px] border border-current/30 bg-transparent">
            <ChevronRight aria-hidden="true" className="size-[18px] ltr:rotate-180" />
          </button>
        )}
        {brand && colours ? (
          <>
            <span aria-hidden="true" className="flex size-11 items-center justify-center overflow-hidden rounded-full text-lg font-bold" style={{ backgroundColor: colours.accent, color: colours.main }}>
              {brand.logoUrl ? <img src={brand.logoUrl} alt="" className="size-full object-cover" /> : [...brand.name][0] ?? ""}
            </span>
            <span className="min-w-0 flex-1 truncate text-base font-bold">{brand.name}</span>
          </>
        ) : (
          <>
            <span className="flex-1 text-[15px] font-semibold">{t.appName}</span>
            <span className="rounded-full bg-green-50 px-2 py-1 text-[11px] text-green-800">{t.saved}</span>
          </>
        )}
        <button type="button" lang={locale === "ar" ? "en" : "ar"} onClick={onToggleLocale} className="min-h-11 px-2 text-xs font-medium underline-offset-4 hover:underline">
          {locale === "ar" ? "English" : "العربية"}
        </button>
      </div>
      {stepper.includes(step as never) && (
        <nav aria-label={t.stepperLabel}>
          <ol className="flex gap-1.5">
            {stepper.map((item, index) => {
              const open = reachable.includes(item) && index <= currentIndex;
              const reached = index <= currentIndex;
              return (
                <li key={item} className="flex-1">
                  <button type="button" disabled={!open} aria-current={item === step ? "step" : undefined} onClick={() => onStep(item)} className="grid min-h-11 w-full content-center gap-1 text-start disabled:cursor-default">
                    <span className="h-1 rounded" style={{ backgroundColor: colours?.accent ?? "currentColor", opacity: reached ? 1 : 0.25 }} />
                    <span className="text-[11px]" style={{ opacity: reached ? 1 : 0.7 }}>{t.steps[item]}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      )}
    </header>
  );
}
