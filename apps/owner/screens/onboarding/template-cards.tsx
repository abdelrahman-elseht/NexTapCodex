// Owns the page step's style choice: the styles shown as cards that render the owner's own page (name, logo, cover, colours, as the Worker
// draws it for guests) in that style: the suggested ones first (closest to the logo's colours first), then "see the other styles" with the
// rest grouped by look, or the single fixed card once the one-time choice is made. Each card opens the full-screen preview
// (template-preview.tsx). Excludes saving the choice (use-onboarding.ts confirmTemplate; it is one-time on the server) and the frames (site-frame.tsx).
import { useState } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { siteTemplate, siteTemplates, type SiteTemplateGroup } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { OnboardingCopy } from "./copy";
import { pageSrc, ScaledSiteFrame, type FrameTarget } from "./site-frame";

const GROUP_ORDER: SiteTemplateGroup[] = ["calm", "bold", "street", "bright"];

/** The suggestions that exist, then every other style in the groups' order: the order the full-screen preview pages through. */
export function styleOrder(suggested: readonly string[]): string[] {
  const known = new Set(siteTemplates.map((template) => template.id));
  const first = [...new Set(suggested)].filter((id) => known.has(id));
  return [...first, ...GROUP_ORDER.flatMap((group) => siteTemplates.filter((template) => template.group === group).map((template) => template.id)).filter((id) => !first.includes(id))];
}

type CardProps = { id: string; t: OnboardingCopy; target: FrameTarget; nonce: number; picked: boolean; closest?: boolean; fixed?: boolean; onPick?: () => void; onPreview?: () => void };

export function StyleCard({ id, t, target, nonce, picked, closest = false, fixed = false, onPick, onPreview }: CardProps) {
  const template = siteTemplate(id);
  return (
    <article data-template={id} data-picked={picked} className={`grid content-start gap-2 rounded-xl border-2 bg-card p-2 ${picked ? "border-foreground" : "border-border"}`}>
      <div className="overflow-hidden rounded-lg border">
        <ScaledSiteFrame src={pageSrc(target, { template: id, nonce })} title={t.styles.cardLabel(template.nameEn)} loadingLabel={t.styles.loading} />
      </div>
      <div className="flex min-h-6 items-center justify-between gap-2 px-0.5">
        <bdi dir="ltr" className="flex items-center gap-1 truncate text-sm font-semibold">{template.nameEn}{fixed && <Lock aria-hidden="true" className="size-3.5" />}</bdi>
        {closest && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs">{t.styles.closest}</span>}
      </div>
      {!fixed && (
        <div className="grid gap-1.5">
          <Button type="button" variant="outline" size="touch" className="w-full" onClick={onPreview}>{t.styles.preview}</Button>
          <Button type="button" size="touch" variant={picked ? "default" : "outline"} aria-pressed={picked} className="w-full" onClick={onPick}>{picked ? t.styles.picked : t.styles.pick}</Button>
        </div>
      )}
    </article>
  );
}

type Props = { t: OnboardingCopy; target: FrameTarget; nonce: number; suggested: string[]; closest: string | null; picked: string | null; fixed: string | null; onPick: (id: string) => void; onPreview: (id: string) => void };

export function StyleChooser({ t, target, nonce, suggested, closest, picked, fixed, onPick, onPreview }: Props) {
  const ids = styleOrder(suggested);
  const first = ids.filter((id) => suggested.includes(id));
  const [all, setAll] = useState(first.length === 0);
  if (fixed) {
    return (
      <section className="grid gap-2" aria-label={t.page.fixedStyle}>
        <h3 className="text-[15px] font-semibold">{t.page.fixedStyle}</h3>
        <div className="w-1/2 min-w-36"><StyleCard id={fixed} t={t} target={target} nonce={nonce} picked fixed /></div>
      </section>
    );
  }
  const rest = ids.filter((id) => !first.includes(id));
  const card = (id: string) => <StyleCard key={id} id={id} t={t} target={target} nonce={nonce} picked={picked === id} closest={id === closest} onPick={() => onPick(id)} onPreview={() => onPreview(id)} />;
  return (
    <section className="grid gap-3">
      <h3 className="text-[15px] font-semibold">{t.page.chooseStyle}</h3>
      {first.length > 0 && (
        <div className="grid gap-2"><h4 className="text-sm text-muted-foreground">{t.styles.suggested}</h4><div className="grid grid-cols-2 gap-3">{first.map(card)}</div></div>
      )}
      {first.length > 0 && <Button type="button" variant="outline" size="touch" className="w-full border-dashed" aria-expanded={all} onClick={() => setAll((value) => !value)}>{all ? t.styles.hideAll : t.styles.seeAll}</Button>}
      {all && GROUP_ORDER.map((group) => {
        const inGroup = rest.filter((id) => siteTemplate(id).group === group);
        return inGroup.length ? <div key={group} className="grid gap-2" data-group={group}><h4 className="text-sm text-muted-foreground">{t.styles.groups[group]}</h4><div className="grid grid-cols-2 gap-3">{inGroup.map(card)}</div></div> : null;
      })}
    </section>
  );
}
