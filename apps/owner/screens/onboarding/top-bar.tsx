// Owns the wizard's top bar: back button, saved note and language switch, the stepper (the page's three parts, Home page, Catalog and
// Cart, each with one segment per step, and "name, n of N" under it), and the flip into the page's own template colours (logo in an
// accent circle, business name) once the template is confirmed.
// Excludes step content and navigation rules (onboarding-screen.tsx).
import { ChevronRight } from "lucide-react";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { OnboardingCopy } from "./copy";
import { GROUPS, type Locale, type Step, type StepperStep } from "./types";

type Props = {
  t: OnboardingCopy; locale: Locale; step: Step; stepper: readonly StepperStep[]; reachable: readonly Step[];
  showBack: boolean; onBack: () => void; onStep: (step: Step) => void; onToggleLocale: () => void;
  brand: { templateId: string; name: string; logoUrl: string } | null;
};

export function TopBar({ t, locale, step, stepper, reachable, showBack, onBack, onStep, onToggleLocale, brand }: Props) {
  const colours = brand ? siteTemplate(brand.templateId).colors : null;
  const currentIndex = stepper.findIndex((item) => item === step);
  const groups = GROUPS.map((group) => ({ id: group.id, steps: group.steps.filter((item) => stepper.includes(item)) })).filter((group) => group.steps.length > 0);
  const currentGroup = groups.findIndex((group) => (group.steps as readonly Step[]).includes(step));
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
      {currentIndex >= 0 && (
        <nav aria-label={t.stepperLabel} className="grid gap-1">
          <ol className="flex gap-2">
            {groups.map((group, groupIndex) => {
              const first = group.steps[0]!;
              const open = groupIndex <= currentGroup && reachable.includes(first);
              return (
                <li key={group.id} style={{ flex: group.steps.length }} data-group={group.id}>
                  <button type="button" disabled={!open} aria-current={groupIndex === currentGroup ? "step" : undefined} onClick={() => onStep(groupIndex === currentGroup ? step : first)}
                    className="grid min-h-11 w-full content-center gap-1 text-start disabled:cursor-default">
                    <span className="flex gap-0.5">
                      {group.steps.map((item) => (
                        <span key={item} data-step-bar={item} className="h-1 flex-1 rounded" style={{ backgroundColor: colours?.accent ?? "currentColor", opacity: stepper.indexOf(item) <= currentIndex ? 1 : 0.25 }} />
                      ))}
                    </span>
                    <span className="text-[11px]" style={{ opacity: groupIndex <= currentGroup ? 1 : 0.7 }}>{t.groups[group.id]}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="text-xs" aria-live="polite">{t.steps[step as keyof typeof t.steps]} · {t.stepCount(currentIndex + 1, stepper.length)}</p>
        </nav>
      )}
    </header>
  );
}
