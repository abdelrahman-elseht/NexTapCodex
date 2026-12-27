// Owns the wizard's slim top bar (about 100 px): back button, quiet saved note and language switch, the stepper (the page's three parts,
// Home page, Catalog and Cart, each one button named for screen readers only, with one segment per step (the page step has one per screen),
// and "name, n of N" under them), and the flip into the page's own template colours (logo in an
// accent circle, business name) once the template is confirmed.
// Excludes step content and navigation rules (onboarding-screen.tsx).
import { ChevronRight } from "lucide-react";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { OnboardingCopy } from "./copy";
import { barSegments, currentSegment } from "./page-screens";
import { GROUPS, type Locale, type PageScreen, type Step, type StepperStep } from "./types";

type Props = {
  t: OnboardingCopy; locale: Locale; step: Step; /** The open screen of the page step. */ screen?: PageScreen; stepper: readonly StepperStep[]; reachable: readonly Step[];
  showBack: boolean; onBack: () => void; onStep: (step: Step) => void; onToggleLocale: () => void;
  brand: { templateId: string; name: string; logoUrl: string } | null;
};

export function TopBar({ t, locale, step, screen = "name", stepper, reachable, showBack, onBack, onStep, onToggleLocale, brand }: Props) {
  const colours = brand ? siteTemplate(brand.templateId).colors : null;
  const segments = barSegments(stepper);
  const current = currentSegment(step, screen);
  const currentIndex = segments.findIndex((item) => item === current);
  const groups = GROUPS.map((group) => ({ id: group.id, steps: group.steps.filter((item) => stepper.includes(item)) })).filter((group) => group.steps.length > 0);
  const currentGroup = groups.findIndex((group) => (group.steps as readonly Step[]).includes(step));
  const style = colours ? { backgroundColor: colours.main, color: colours.onMain } : undefined;
  return (
    <header key={brand ? "branded" : "plain"} data-branded={brand ? "true" : "false"} style={style}
      className={`ob-bar grid px-4 pt-2 ${currentIndex >= 0 ? "pb-1" : "pb-2"} ${brand ? "ob-flip" : "border-b bg-background"}`}>
      <div className="flex items-center gap-2.5">
        {showBack && (
          <button type="button" aria-label={t.back} onClick={onBack} className="flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-current/30 bg-transparent">
            <ChevronRight aria-hidden="true" className="size-[18px] ltr:rotate-180" />
          </button>
        )}
        {brand && colours ? (
          <>
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-base font-bold" style={{ backgroundColor: colours.accent, color: colours.main }}>
              {brand.logoUrl ? <img src={brand.logoUrl} alt="" className="size-full object-cover" /> : [...brand.name][0] ?? ""}
            </span>
            <span className="min-w-0 flex-1 truncate text-base font-bold">{brand.name}</span>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{t.appName}</span>
            <span className="text-[11px] text-muted-foreground">{t.saved}</span>
          </>
        )}
        <button type="button" lang={locale === "ar" ? "en" : "ar"} onClick={onToggleLocale} className="min-h-11 shrink-0 px-2 text-xs font-medium underline-offset-4 hover:underline">
          {locale === "ar" ? "English" : "العربية"}
        </button>
      </div>
      {currentIndex >= 0 && (
        // each part's button is a 44 px tap area with its segments at the top; the step's line sits inside that height, under them
        <nav aria-label={t.stepperLabel} className="relative">
          <ol className="flex gap-2">
            {groups.map((group, groupIndex) => {
              const first = group.steps[0]!;
              const open = groupIndex <= currentGroup && reachable.includes(first);
              const bars = barSegments(group.steps);
              return (
                <li key={group.id} style={{ flex: bars.length }} data-group={group.id}>
                  <button type="button" disabled={!open} aria-label={t.groups[group.id]} aria-current={groupIndex === currentGroup ? "step" : undefined} onClick={() => onStep(groupIndex === currentGroup ? step : first)}
                    className="flex h-11 w-full items-start gap-0.5 pt-2.5 disabled:cursor-default">
                    {bars.map((item) => (
                      <span key={item} data-step-bar={item} className="h-1 flex-1 rounded" style={{ backgroundColor: colours?.accent ?? "currentColor", opacity: segments.indexOf(item) <= currentIndex ? 1 : 0.25 }} />
                    ))}
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="pointer-events-none absolute inset-x-0 bottom-1.5 truncate text-xs" aria-live="polite">{step === "page" ? t.screens[screen] : t.steps[step as keyof typeof t.steps]} · {t.stepCount(currentIndex + 1, segments.length)}</p>
        </nav>
      )}
    </header>
  );
}
