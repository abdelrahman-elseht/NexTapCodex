// The "look" screen of the new setup (piece B of docs/specs/ui-refactor/ONBOARDING.md): "Which look is yours?". The page
// styles drawn with the café's own name, logo and cover, and colour dots from the logo, from the posts and any other,
// which choose the styles shown. The style is chosen once, after the same question as everywhere else. Excludes the colour
// rules (look-colours.ts); the carousel, full page, question and choice are today's setup's and the page editor's own.
import type { Anchor } from "@/apps/owner/help/anchors";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Lock, Maximize2, Pipette } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { cn } from "@/apps/shared/utils";
import { siteTemplate, siteTemplates } from "@/workers/phase1-foundation/src/domain/site-templates";
import { pick } from "../../live-editor/copy";
import { styleCopy } from "../../live-editor/look/style-copy";
import { useStyleChoice } from "../../live-editor/look/use-style-choice";
import { translatedText } from "../../live-editor/translations/translation-fields";
import { useBrowserPreview, type DrawOptions } from "../../onboarding/browser-preview";
import { ConfirmSheet } from "../../onboarding/confirm-sheet";
import { StyleCarousel, StylePage } from "../../onboarding/style-carousel";
import { StylePreview } from "../../onboarding/template-preview";
import { guestViewer } from "../page-preview";
import { useReading } from "../reading";
import { useSetup, useStepFrame } from "../step";
import { firstStyles, logoDots, OTHER_COLOURS, postDots, stylesNear, type Dot } from "./look-colours";
import { withoutIntro } from "./look-quiet";
import { useKept, useLookColours } from "./use-look-colours";
import "./look.css";

/** `from`: the dot pressed, "all" for every style, "" before any press. */
type Picked = { style: string; from: string; colours: string[] };

const fill = (colours: readonly string[]) => (colours.length > 1 ? `linear-gradient(135deg, ${colours[0]} 50%, ${colours[1]} 50%)` : colours[0]);

function Swatch({ label, colours, on, onPress }: { label: string; colours: readonly string[]; on: boolean; onPress: () => void }) {
  return (
    <button type="button" aria-label={label} aria-pressed={on} onClick={onPress} data-colour={colours.join(" ")}
      className="grid size-11 shrink-0 place-content-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 motion-reduce:transition-none">
      <span aria-hidden="true" className={cn("size-9 rounded-full ring-1 ring-black/15", on && "outline-2 outline-offset-2 outline-foreground")} style={{ background: fill(colours) }} />
    </button>
  );
}

const Group = ({ title, help, children }: { title: string; help?: Anchor; children: ReactNode }) => (
  <div role="group" data-help={help} aria-label={title} className="grid content-start gap-1">
    <span aria-hidden="true" className="text-sm text-muted-foreground">{title}</span>
    <div className="flex flex-wrap">{children}</div>
  </div>
);

export default function Screen() {
  const { locale, businessId, pageId, model, next } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const words = styleCopy(locale);
  const { suggestion } = useReading();
  const colours = useLookColours();
  const [picked, keep] = useKept<Picked>("look", { style: "", from: "", colours: [] });
  const choice = useStyleChoice(businessId);
  const browser = useBrowserPreview({ active: true, model, businessId, pageId });
  const drawRef = useRef(browser.draw);
  drawRef.current = browser.draw;
  const draw = useCallback((options?: DrawOptions) => {
    const html = drawRef.current({ viewer: locale, ...options });
    return html === null ? null : withoutIntro(html);
  }, [locale]);
  const target = { businessId, pageId, viewer: locale };
  // The full page is the demo business; when that cannot be drawn it is the owner's own page, drawn in a language guests
  // read so that its About and service cards are on it.
  const viewer = guestViewer(model, locale);
  const drawOwn = useCallback((options?: DrawOptions) => draw({ viewer, ...options }), [draw, viewer]);
  const frames = { t: words, target, nonce: 0, ready: true, draw: browser.ready ? draw : null, waiting: browser.pending };
  const [full, setFull] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);

  const logo = logoDots(colours.logo);
  const posts = postDots(colours.posts);
  const first = firstStyles({ suggested: suggestion?.templateIds ?? [], closest: suggestion?.templateChoice?.closest ?? null, logo: colours.logo, posts: colours.posts });
  const listed = picked.from === "all" ? siteTemplates.map((template) => template.id) : picked.from ? stylesNear(picked.colours) : first;
  // a style already looked at stays, also when the reader's answer changes the list meanwhile
  const ids = picked.style && !listed.includes(picked.style) ? [picked.style, ...listed] : listed;
  const options = choice.options;
  const fixed = options && !options.canChooseTemplate ? options.brand.siteTemplateId ?? "classic" : null;
  const current = fixed ?? (picked.style || ids[0]!);
  const marked = picked.from || (logo[0]?.key ?? posts[0]?.key ?? "");

  const show = (from: string, dots: string[]) => {
    const list = from === "all" ? siteTemplates.map((template) => template.id) : stylesNear(dots);
    keep({ from, colours: dots, style: from === "all" ? current : list[0] ?? "" });
  };
  const swatch = (dot: Dot, label: string) => <Swatch key={dot.key} label={label} colours={dot.colours} on={marked === dot.key} onPress={() => show(dot.key, dot.colours)} />;

  useStepFrame({
    ...(fixed || choice.failed ? {} : { primary: t("Use this look", "استخدم هذا الشكل"), disabled: !options }),
    onPrimary: () => {
      if (fixed || !options) return true;
      choice.clearError();
      setAsking(true);
      return false;
    },
  });
  const confirm = () => void choice.choose(current).then((ok) => { if (ok) { setAsking(false); next("look"); } });

  const fullButton = (
    <Button type="button" variant="secondary" size="touch" data-help="tour.setup.look.full" className="shrink-0 rounded-[10px] px-3" onClick={() => setFull(Math.max(0, ids.indexOf(current)))}>
      <Maximize2 aria-hidden="true" />{t("See the full page", "الصفحة كاملة")}
    </Button>
  );
  const name = (locale !== model.language && translatedText(model, { id: "businessName", spot: [], field: "businessName", label: ["", ""] }, locale)) || model.businessName;

  return (
    <div className="grid gap-2" data-look-frames>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{fixed ? words.page.fixedStyle : t("Which look is yours?", "أي شكل يشبهك؟")}</h1>
        <p className="text-sm text-muted-foreground">
          {fixed ? t("Already chosen. To change it, contact NexTap.", "اخترته من قبل. لتغييره، تواصل مع NexTap.") : t("Your own logo, name and photo in each.", "شعارك واسمك وصورتك في كل شكل.")}
        </p>
      </div>
      {choice.failed ? (
        <div role="alert" className="grid justify-items-center gap-3 py-6 text-center text-sm">
          <p>{t("Page styles could not load.", "تعذّر تحميل الأشكال.")}</p>
          <Button type="button" variant="outline" size="touch" onClick={choice.retry}>{t("Try again", "حاول مرة أخرى")}</Button>
        </div>
      ) : !options ? <LoadingState label={words.styles.loading} /> : fixed ? (
        <div className="grid justify-items-center gap-3">
          <div data-template={fixed} className="w-[220px] overflow-hidden rounded-[14px] border"><StylePage id={fixed} frames={frames} height={640} /></div>
          <p className="flex items-center gap-1.5 text-base font-semibold"><bdi dir="ltr">{siteTemplate(fixed).nameEn}</bdi><Lock aria-hidden="true" className="size-4" /></p>
          {fullButton}
        </div>
      ) : (
        <>
          <div data-help="tour.setup.look.styles" className="min-w-0"><StyleCarousel frames={frames} locale={locale} ids={ids} current={current} onSelect={(style) => keep({ ...picked, style })} /></div>
          <div className="flex min-h-11 items-center justify-between gap-2">
            <p className="grid min-w-0 justify-items-start" aria-live="polite">
              <bdi dir="ltr" className="max-w-full truncate text-base font-semibold">{siteTemplate(current).nameEn}</bdi>
              <span className="text-sm text-muted-foreground">{t(`${ids.indexOf(current) + 1} of ${ids.length}, swipe`, `${ids.indexOf(current) + 1} من ${ids.length}، اسحب`)}</span>
            </p>
            {fullButton}
          </div>
          {(logo.length > 0 || posts.length > 0) && (
            <div className="flex flex-wrap gap-x-8 gap-y-2" data-own-colours data-help="tour.setup.look.own">
              {logo.length > 0 && <Group title={t("From your logo", "من شعارك")}>{logo.map((dot, index) => swatch(dot, t(`Logo colour ${index + 1}`, `لون الشعار ${index + 1}`)))}</Group>}
              {posts.length > 0 && <Group title={t("From your posts", "من منشوراتك")}>{posts.map((dot, index) => swatch(dot, t(`Colour ${index + 1} of your posts`, `لون المنشورات ${index + 1}`)))}</Group>}
            </div>
          )}
          <Group help="tour.setup.look.other" title={logo.length || posts.length ? t("Any other colour", "أي لون آخر") : t("Pick a colour", "اختر لونًا")}>
            {OTHER_COLOURS.map((colour) => swatch({ key: colour.hex, colours: [colour.hex] }, t(colour.en, colour.ar)))}
            <label className="relative grid size-11 shrink-0 cursor-pointer place-content-center rounded-full focus-within:ring-3 focus-within:ring-ring/50">
              <span aria-hidden="true" className={cn("grid size-9 place-content-center rounded-full bg-muted", marked === "own" && "outline-2 outline-offset-2 outline-foreground")}><Pipette className="size-4" /></span>
              <span className="sr-only">{t("Choose your own colour", "اختر لونك")}</span>
              <input type="color" className="absolute inset-0 size-full cursor-pointer opacity-0" data-own-colour
                value={picked.from === "own" ? picked.colours[0] : "#aa1f2e"} onChange={(event) => show("own", [event.target.value])} />
            </label>
          </Group>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{t("A colour shows the looks closest to it.", "اللون يعرض أقرب الأشكال إليه.")}</p>
            <button type="button" aria-pressed={picked.from === "all"} onClick={() => show("all", [])} data-all-looks data-help="tour.setup.look.all"
              className={cn("min-h-11 shrink-0 text-sm underline underline-offset-4", picked.from === "all" ? "font-semibold" : "text-muted-foreground")}>
              {t(`All ${siteTemplates.length} looks`, `كل الأشكال (${siteTemplates.length})`)}
            </button>
          </div>
        </>
      )}
      <ConfirmSheet open={asking} onClose={() => { if (!choice.busy) setAsking(false); }} error={choice.error}
        title={words.page.sheetTitle(siteTemplate(current).nameEn)} body={words.page.sheetBody}
        actions={[
          { label: t("Use this look", "استخدم هذا الشكل"), busy: choice.busy, disabled: choice.busy, onPress: confirm },
          { label: t("Look at others", "شاهد أشكالًا أخرى"), variant: "outline", disabled: choice.busy, onPress: () => setAsking(false) },
        ]} />
      {full !== null && (
        <StylePreview t={{ ...words, styles: { ...words.styles, use: t("Use this look", "استخدم هذا الشكل") } }} locale={locale} target={{ ...target, viewer }} nonce={0} draw={browser.ready ? drawOwn : null} waiting={browser.pending} tidy={withoutIntro} ids={ids} index={full} listLabel={t("Looks", "الأشكال")}
          demo={browser.context ? { model, context: browser.context, language: locale, name, area: model.location ?? "", fallbackName: words.styles.demoName } : null}
          onIndex={setFull} onClose={() => setFull(null)}
          {...(fixed ? {} : { onChoose: (style: string) => { keep({ ...picked, style }); setFull(null); choice.clearError(); setAsking(true); } })} />
      )}
    </div>
  );
}
