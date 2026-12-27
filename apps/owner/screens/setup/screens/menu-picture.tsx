// Owns the picture on the "menu-ready" checkpoint: the owner's own page drawn in the browser and opened on its menu, still
// inside the checkpoints' phone shape, and tried full size once pressed (scrolled, sections and item windows pressed).
// The page does nothing real here (the full-page demo's guard). When it cannot be drawn here, the frame's own page preview
// shows instead. Excludes the phone's shape (phone-frame.tsx) and the drawing (browser-preview.ts).
import { useMemo, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { useBrowserPreview } from "../../onboarding/browser-preview";
import { DEMO_SANDBOX, withDemoGuard } from "../../onboarding/demo-guard";
import { pageSrc, ScaledSiteFrame, SiteFrame } from "../../onboarding/site-frame";
import { setupCopy } from "../copy";
import { PagePreview } from "../page-preview";
import { useSetup } from "../step";
import { PHONE_PAGE_HEIGHT, PhoneFrame } from "./phone-frame";

/** The page builds its menu only when its tab is pressed, so the drawn page presses it until the menu is there. */
const OPEN_MENU = `<script>(function(){var cover=document.getElementById("preloader");if(cover)cover.remove();document.documentElement.removeAttribute("data-loading");var tries=0,timer=setInterval(function(){var tab=document.querySelector('.tab[data-index="1"]');var there=document.querySelector(".product[data-i]");if(tab&&!there)tab.click();if(there||++tries>40)clearInterval(timer)},200)})()</script>`;
const onMenu = (html: string) => html.replace("</body>", () => `${OPEN_MENU}</body>`);

export function MenuPicture() {
  const { businessId, pageId, locale, model } = useSetup();
  const t = setupCopy(locale);
  const browser = useBrowserPreview({ active: true, model, businessId, pageId });
  // the drawn page's own language switch
  const [lang, setLang] = useState<string | null>(null);
  const [trying, setTrying] = useState(false);
  const draw = useMemo(() => (browser.ready ? () => {
    const page = browser.draw({ lang, viewer: locale });
    return page && onMenu(withDemoGuard(page));
  } : null), [browser.ready, browser.draw, lang, locale]);
  const src = pageSrc({ businessId, pageId, viewer: locale }, { lang });

  if (browser.failed) return <PagePreview />;
  return (
    <>
      <PhoneFrame label={locale === "en" ? "Try your menu" : "جرّب قائمتك"} onPress={() => setTrying(true)}>
        <ScaledSiteFrame key={lang ?? ""} src={src} draw={draw} waiting={!browser.ready} height={PHONE_PAGE_HEIGHT} title={t.preview} loadingLabel={t.loading} />
      </PhoneFrame>
      <Sheet open={trying} onOpenChange={setTrying}>
        <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto data-[side=bottom]:h-[92svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
            <SheetTitle>{t.preview}</SheetTitle>
            <Button type="button" variant="ghost" size="touch" onClick={() => setTrying(false)}>{t.close}</Button>
          </div>
          {trying && <SiteFrame key={lang ?? ""} src={src} draw={draw} waiting={!browser.ready} sandbox={DEMO_SANDBOX} onLanguage={setLang} title={t.preview} loadingLabel={t.loading} className="min-h-0 flex-1" />}
        </SheetContent>
      </Sheet>
    </>
  );
}
