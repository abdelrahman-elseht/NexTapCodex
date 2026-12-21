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
import type { DrawOptions } from "./browser-preview";

const GROUP_ORDER: SiteTemplateGroup[] = ["calm", "bold", "street", "bright"];

/** The suggestions that exist, then every other style in the groups' order: the order the full-screen preview pages through. */
export function styleOrder(suggested: readonly string[]): string[] {
  const known = new Set(siteTemplates.map((template) => template.id));
  const first = [...new Set(suggested)].filter((id) => known.has(id));
  return [...first, ...GROUP_ORDER.flatMap((group) => siteTemplates.filter((template) => template.group === group).map((template) => template.id)).filter((id) => !first.includes(id))];
}

type CardProps = { id: string; t: OnboardingCopy; target: FrameTarget; nonce: number; ready?: boolean; draw?: ((options?: DrawOptions) => string | null) | null; waiting?: boolean; picked: boolean; closest?: boolean; fixed?: boolean; onPick?: () => void; onPreview?: () => void };

export function StyleCard({ id, t, target, nonce, ready = true, draw = null, waiting = false, picked, closest = false, fixed = false, onPick, onPreview }: CardProps) {
  const template = siteTemplate(id);
  return (
    <article data-template={id} data-picked={picked} className={`grid content-start gap-2 rounded-xl border-2 bg-card p-2 ${picked ? "border-foreground" : "border-border"}`}>
      <div className="overflow-hidden rounded-lg border">
        {ready
          ? <ScaledSiteFrame src={pageSrc(target, { template: id, nonce })} draw={draw ? () => draw({ template: id }) : null} waiting={waiting} title={t.styles.cardLabel(template.nameEn)} loadingLabel={t.styles.loading} retryLabel={t.styles.failed} />
          : <p role="status" className="grid aspect-[390/720] place-content-center bg-muted p-2 text-center text-xs text-muted-foreground">{t.styles.loading}</p>}
      </div>
      {closest && <span className="justify-self-start rounded-full bg-muted px-2 py-0.5 text-xs">{t.styles.closest}</span>}
      <div className="flex min-h-6 items-start gap-1 px-0.5">
        <bdi dir="ltr" className="min-w-0 break-words text-sm font-semibold leading-snug">{template.nameEn}</bdi>
        {fixed && <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />}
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

type Props = { t: OnboardingCopy; target: FrameTarget; nonce: number; ready?: boolean; draw?: ((options?: DrawOptions) => string | null) | null; waiting?: boolean; suggested: string[]; closest: string | null; picked: string | null; fixed: string | null; onPick: (id: string) => void; onPreview: (id: string) => void };

export function StyleChooser({ t, target, nonce, ready = true, draw = null, waiting = false, suggested, closest, picked, fixed, onPick, onPreview }: Props) {
  const ids = styleOrder(suggested);
  const first = ids.filter((id) => suggested.includes(id));
  const [all, setAll] = useState(first.length === 0);
  if (fixed) {
    return (
      <section className="grid gap-2" aria-label={t.page.fixedStyle}>
        <h3 className="text-[15px] font-semibold">{t.page.fixedStyle}</h3>
        <div className="w-1/2 min-w-36"><StyleCard id={fixed} t={t} target={target} nonce={nonce} ready={ready} draw={draw} waiting={waiting} picked fixed /></div>
      </section>
    );
  }
  const rest = ids.filter((id) => !first.includes(id));
  const card = (id: string) => <StyleCard key={id} id={id} t={t} target={target} nonce={nonce} ready={ready} draw={draw} waiting={waiting} picked={picked === id} closest={id === closest} onPick={() => onPick(id)} onPreview={() => onPreview(id)} />;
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
