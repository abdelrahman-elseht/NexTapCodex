// Owns the last step before going live: what is still undone (the skipped steps, each one tap away) and, when the page
// lacks a name or number, one line saying so. The publish button and confirm sheet live in the screen's footer.
import { ChevronRight } from "lucide-react";
import type { OnboardingCopy } from "../copy";
import type { Step } from "../types";

/**
 * What the publish step lists as still to do: the steps the owner skipped (that this plan has), then the menu when the catalog has no product, however the owner got here
 * (`products` is null until the catalog has loaded, and the menu is not listed then).
 */
export function pendingSteps(skipped: readonly string[], stepper: readonly string[], products: number | null): Step[] {
  const steps = skipped.filter((item): item is Step => stepper.includes(item)) as Step[];
  return products === 0 && stepper.includes("menu") && !steps.includes("menu") ? ["menu", ...steps] : steps;
}

type Props = { t: OnboardingCopy; skipped: Step[]; basicsMissing: boolean; issue: string; onGo: (step: Step) => void };

export function PublishStep({ t, skipped, basicsMissing, issue, onGo }: Props) {
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold">{t.publish.title}</h1>
      {skipped.length > 0 && (
        <section className="grid gap-1" aria-label={t.publish.remaining}>
          <h2 className="text-sm font-semibold">{t.publish.remaining}</h2>
          <ul className="grid">
            {skipped.map((step) => (
              <li key={step}>
                <button type="button" onClick={() => onGo(step)} className="flex min-h-12 w-full items-center gap-3 border-b text-start text-base">
                  <span className="flex-1">{t.steps[step as keyof typeof t.steps]}</span>
                  <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {basicsMissing && <p role="status" className="text-sm text-red-700">{t.publish.needBasics}</p>}
      {issue && <p role="alert" className="text-sm text-red-700">{issue}</p>}
    </div>
  );
}
