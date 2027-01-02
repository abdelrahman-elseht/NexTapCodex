// Owns picking the page style from the page, once: setup's own style screen without its steps (the owner's name, logo and
// cover in each style, the colours, the full page and the search), "Use this style" and the same question setup asks. A
// style already chosen shows locked. Excludes the choice itself (use-style-choice.ts). Loaded when first opened.
import { useCallback, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { TourButton } from "@/apps/owner/ui";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { useBrowserPreview, type DrawOptions } from "@/apps/owner/screens/onboarding/browser-preview";
import { ConfirmSheet } from "@/apps/owner/screens/onboarding/confirm-sheet";
import { forYouStyles } from "@/apps/owner/screens/onboarding/style-colours";
import { StyleScreen, type StyleList } from "@/apps/owner/screens/onboarding/steps/style";
import { StylePreview } from "@/apps/owner/screens/onboarding/template-preview";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import { pick } from "../copy";
import type { EditorContext } from "../editors/photo-picker";
import type { ProfileModel } from "../profile-model";
import { translatedText } from "../translations/translation-fields";
import { styleCopy } from "./style-copy";
import type { StyleChoice } from "./use-style-choice";

export default function PageStyleScreen({ ctx, model, choice, onBack, onChosen }: {
  ctx: EditorContext; model: ProfileModel; choice: StyleChoice; onBack: () => void; onChosen: () => void;
}) {
  const { businessId, pageId, locale } = ctx;
  const t = styleCopy(locale);
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const browser = useBrowserPreview({ active: true, model, businessId, pageId });
  const drawRef = useRef(browser.draw);
  drawRef.current = browser.draw;
  const draw = useCallback((options?: DrawOptions) => drawRef.current({ viewer: locale, ...options }), [locale]);
  const target = { businessId, pageId, viewer: locale };
  const frames = { t, target, nonce: 0, ready: true, draw: browser.ready ? draw : null, waiting: browser.pending };
  const [picked, setPicked] = useState<string | null>(null);
  const [full, setFull] = useState<(StyleList & { index: number }) | null>(null);
  const [asking, setAsking] = useState(false);

  const options = choice.options;
  const fixed = options && !options.canChooseTemplate ? options.brand.siteTemplateId ?? "classic" : null;
  const current = fixed ?? picked ?? forYouStyles([], null)[0]!;
  const name = (locale !== model.language && translatedText(model, { id: "businessName", spot: [], field: "businessName", label: ["", ""] }, locale)) || model.businessName;
  const ask = () => { choice.clearError(); setAsking(true); };
  const confirm = () => void choice.choose(current).then((ok) => { if (ok) { setAsking(false); onChosen(); } });

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="page-style">
      <header className="flex shrink-0 items-center justify-between px-3 pt-2">
        <Button type="button" variant="ghost" size="touch-icon" data-help="part.back" aria-label={say("Back", "رجوع")} onClick={onBack}>
          <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        {options && <TourButton sub="page-style" />}
      </header>
      {/* A lesson points at the styles and the button together: looking is free, "Use this style" asks once more. */}
      <div data-help="template.choices" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-[430px] grid-cols-1 gap-3 px-4 pt-2 pb-3">
          {!options ? (choice.failed
            ? <div role="alert" className="grid justify-items-center gap-3 py-8 text-center text-sm"><p>{say("Page styles could not load.", "تعذر تحميل الأشكال.")}</p><Button type="button" variant="outline" className="min-h-11" onClick={choice.retry}>{say("Try again", "حاول مرة أخرى")}</Button></div>
            : <LoadingState label={t.styles.loading} />) : (
            <StyleScreen frames={frames} locale={locale} suggested={[]} closest={null} current={current} fixed={fixed} onPick={setPicked}
              onFull={(list) => setFull({ ...list, index: Math.max(0, list.ids.indexOf(current)) })} />
          )}
          {fixed && <p data-help="template.set" className="text-center text-sm text-muted-foreground">{say("To change it, contact NexTap.", "لتغييره، تواصل مع NexTap.")}</p>}
        </div>
      </div>
      {options && !fixed && (
        <div className="shrink-0 border-t bg-background px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto grid w-full max-w-[430px] gap-2">
            <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-help="tour.style.use" onClick={ask}>{t.styles.use}</Button>
          </div>
        </div>
      )}
      </div>
      <ConfirmSheet open={asking} onClose={() => { if (!choice.busy) setAsking(false); }} error={choice.error}
        title={t.page.sheetTitle(siteTemplate(current).nameEn)} body={t.page.sheetBody}
        actions={[
          { label: t.styles.use, help: "template.use", busy: choice.busy, disabled: choice.busy, onPress: confirm },
          { label: say("Look at others", "شاهد أشكالًا أخرى"), variant: "outline", disabled: choice.busy, onPress: () => setAsking(false) },
        ]} />
      {full && (
        <StylePreview t={t} locale={locale} target={target} nonce={0} draw={browser.ready ? draw : null} waiting={browser.pending} ids={full.ids} index={full.index} listLabel={full.label}
          demo={browser.context ? { model, context: browser.context, language: locale, name, area: model.location ?? "", fallbackName: t.styles.demoName } : null}
          onIndex={(index) => setFull({ ...full, index })} onClose={() => setFull(null)}
          {...(fixed ? {} : { onChoose: (id: string) => { setPicked(id); setFull(null); ask(); } })} />
      )}
    </div>
  );
}
