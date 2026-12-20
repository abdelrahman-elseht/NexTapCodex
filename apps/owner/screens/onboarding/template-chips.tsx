// Owns the page step's style choice: up to three suggested template chips in the templates' own colours, "choose another style"
// opening the full list (apps/owner/plan-template.tsx's TemplateChoices), or the single fixed chip once the choice is made.
// Excludes saving the choice (use-onboarding.ts confirmTemplate; it is one-time on the server).
import { useState } from "react";
import { Lock } from "lucide-react";
import { TemplateChoices } from "@/apps/owner/plan-template";
import { Button } from "@/apps/shared/components/ui/button";
import { siteTemplate, siteTemplates } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { OnboardingCopy } from "./copy";
import type { Locale } from "./types";

export function TemplateChip({ id, selected, disabled = false, fixed = false, onPick }: { id: string; selected: boolean; disabled?: boolean; fixed?: boolean; onPick?: () => void }) {
  const template = siteTemplate(id);
  const { main, accent, page } = template.colors;
  return (
    <button type="button" data-template={id} aria-pressed={selected} disabled={disabled} onClick={onPick}
      className={`flex min-h-11 flex-1 flex-col overflow-hidden rounded-xl border-2 p-0 text-start ${selected ? "border-foreground" : "border-border"}`} style={{ backgroundColor: page }}>
      <span className="flex h-11 w-full items-center justify-center" style={{ backgroundColor: main }}>
        <span className="size-5 rounded-full" style={{ backgroundColor: accent }} />
      </span>
      <span className="grid w-full gap-1 p-1.5">
        <span className="h-3 rounded" style={{ backgroundColor: accent }} />
        <bdi dir="ltr" className="flex items-center justify-center gap-1 text-xs font-semibold" style={{ color: main }}>
          {template.nameEn}{fixed && <Lock aria-hidden="true" className="size-3" />}
        </bdi>
      </span>
    </button>
  );
}

type Props = { t: OnboardingCopy; locale: Locale; suggested: string[]; picked: string | null; fixed: string | null; onPick: (id: string) => void };

export function TemplateChooser({ t, locale, suggested, picked, fixed, onPick }: Props) {
  const [all, setAll] = useState(suggested.length === 0);
  if (fixed) {
    return (
      <section className="grid gap-2" aria-label={t.page.fixedStyle}>
        <h3 className="text-[15px] font-semibold">{t.page.fixedStyle}</h3>
        <div className="flex"><div className="w-1/3 min-w-28 flex-none"><TemplateChip id={fixed} selected fixed disabled /></div></div>
      </section>
    );
  }
  const known = new Set(siteTemplates.map((template) => template.id));
  const ids = suggested.filter((id) => known.has(id));
  return (
    <section className="grid gap-2">
      <h3 className="text-[15px] font-semibold">{t.page.chooseStyle}</h3>
      {ids.length > 0 && <div className="flex gap-2">{ids.map((id) => <TemplateChip key={id} id={id} selected={picked === id} onPick={() => onPick(id)} />)}</div>}
      {ids.length > 0 && !all && <Button type="button" variant="outline" size="touch" className="border-dashed" onClick={() => setAll(true)}>{t.page.chooseAnother}</Button>}
      {all && <TemplateChoices locale={locale} selected={picked ?? ids[0] ?? "classic"} onSelect={(template) => onPick(template.id)} />}
    </section>
  );
}
