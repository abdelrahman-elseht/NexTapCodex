// Owns Home's "Finish setting up" card for someone part way through the new setup: a bar per part, what comes next and
// one button back to where they stopped. Excludes when it shows (../onboarding/home-cards.tsx).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { readPlanFeatures } from "@/apps/owner/plan-features";
import { pathFor } from "@/apps/owner/ui";
import type { Locale } from "../onboarding/types";
import { setupCopy } from "./copy";
import { nextPart, partsFor, type SetupPlan, type SetupPosition } from "./flow";
import { planOf } from "./use-setup";

export function SetupCardBody({ locale, plan, position, href }: { locale: Locale; plan: SetupPlan; position: SetupPosition; href: string }) {
  const t = setupCopy(locale).card;
  const next = nextPart(position, plan);
  return (
    <div className="grid gap-2 rounded-xl border p-4" data-setup-card>
      <h2 className="text-base font-semibold">{t.title}</h2>
      <div aria-hidden="true" className="flex gap-1.5">
        {partsFor(plan).map((part) => <span key={part} data-bar={position.passed.includes(part) ? "on" : "off"} className={cn("h-1 flex-1 rounded", position.passed.includes(part) ? "bg-foreground" : "bg-border")} />)}
      </div>
      <p className="text-sm text-muted-foreground">{next ? t.next[next] : t.publish}</p>
      <Button nativeButton={false} size="touch" className="h-12 rounded-xl text-base font-semibold" render={<Link to={href} />}>{t.go}</Button>
    </div>
  );
}

export function SetupCard({ businessId, pageId, locale, position }: { businessId: string; pageId: string; locale: Locale; position: SetupPosition }) {
  const [plan, setPlan] = useState<SetupPlan | null>(null);
  useEffect(() => {
    let current = true;
    // a plan that cannot be read shows every part; the setup itself reads it again
    void readPlanFeatures(businessId).then((read) => { if (current) setPlan(planOf(read?.features ?? {})); });
    return () => { current = false; };
  }, [businessId]);
  return plan && <SetupCardBody locale={locale} plan={plan} position={position} href={pathFor(businessId, pageId, "setup/new")} />;
}
