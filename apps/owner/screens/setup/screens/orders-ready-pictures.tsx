// Owns the three small pictures at the top of the last checkpoint: the top of the page, its menu and its QR code. The page
// is drawn in the browser from the draft (today's setup's browser-preview.ts), or by the Worker when that cannot be; a
// press opens it in full. Excludes the list under them (orders-ready.tsx).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { renderBrandedQrSvg } from "@/apps/shared/qr/branded-qr";
import { absoluteProfileUrl } from "@/apps/shared/qr/profile-qr-files";
import type { QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";
import { ownerGet } from "@/apps/owner/api";
import { useBrowserPreview } from "../../onboarding/browser-preview";
import { withDemoGuard } from "../../onboarding/demo-guard";
import { pageSrc, ScaledSiteFrame } from "../../onboarding/site-frame";
import { previewKeys, usePreviewNonce } from "../../onboarding/use-preview-nonce";
import { setupCopy } from "../copy";
import { PagePreview } from "../page-preview";
import { useSetup } from "../step";

/** A small picture has no use for the page's opening; on a café with no name it would stand still on its bare count. */
const NO_OPENING = `<script>(function(){var cover=document.getElementById("preloader");if(cover)cover.remove();document.documentElement.removeAttribute("data-loading")})()</script>`;
/** The page builds its menu only when its tab is pressed, so the drawn page presses it (as menu-picture.tsx does). */
const OPEN_MENU = `<script>(function(){var tries=0,timer=setInterval(function(){var tab=document.querySelector('.tab[data-index="1"]');var there=document.querySelector(".product[data-i]");if(tab&&!there)tab.click();if(there||++tries>40)clearInterval(timer)},200)})()</script>`;

/** Each picture is a page 390 wide cut to this height, so it keeps its shape at any width. */
const HEIGHT = 500;

function Tile({ label, onPress, children }: { label: string; onPress?: () => void; children: ReactNode }) {
  return (
    <div className="relative aspect-[390/500] overflow-hidden rounded-xl border" data-ready-picture>
      {children}
      {onPress && <button type="button" aria-label={label} onClick={onPress} className="absolute inset-0 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset" />}
    </div>
  );
}

function useQr(businessId: string, pageId: string): string | null {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    ownerGet<{ style: QrStyle; page: { url: string | null } }>(businessId, pageId, "/share").then((share) => {
      // the small picture leaves the logo out; the screen after publishing draws the whole code
      if (current && share.page.url) setSvg(renderBrandedQrSvg(absoluteProfileUrl(share.page.url), share.style, null));
    }).catch(() => undefined);
    return () => { current = false; };
  }, [businessId, pageId]);
  return svg;
}

export function ReadyPictures({ menu }: { /** The menu holds items to show. */ menu: boolean }) {
  const { businessId, pageId, locale, model, draft } = useSetup();
  const t = setupCopy(locale);
  const browser = useBrowserPreview({ active: true, model, businessId, pageId });
  const noSave = useCallback(() => Promise.resolve(), []);
  const keys = useMemo(() => previewKeys(model), [model]);
  const preview = usePreviewNonce(true, keys.page, browser.ready ? noSave : draft.flush);
  const src = pageSrc({ businessId, pageId, viewer: locale }, { nonce: preview.nonce });
  const svg = useQr(businessId, pageId);
  const [looking, setLooking] = useState(false);
  const waiting = browser.pending || !preview.ready;
  const [drawTop, drawMenu] = useMemo(() => {
    if (!browser.ready) return [null, null];
    const drawn = (scripts: string) => () => {
      const page = browser.draw({ viewer: locale });
      return page && withDemoGuard(page).replace("</body>", () => `${scripts}</body>`);
    };
    return [drawn(NO_OPENING), drawn(NO_OPENING + OPEN_MENU)];
  }, [browser.ready, browser.draw, locale]);
  const open = () => setLooking(true);

  return (
    <>
      <div className="mx-auto grid w-full max-w-[21rem] auto-cols-fr grid-flow-col gap-2" data-ready-pictures>
        <Tile label={t.preview} onPress={open}>
          <ScaledSiteFrame key={preview.nonce} src={src} draw={drawTop} waiting={waiting} height={HEIGHT} title={t.preview} loadingLabel={t.loading} />
        </Tile>
        {menu && drawMenu && (
          <Tile label={t.preview} onPress={open}>
            <ScaledSiteFrame key={preview.nonce} src={`${src}&menu`} draw={drawMenu} waiting={waiting} height={HEIGHT} title={t.preview} loadingLabel={t.loading} />
          </Tile>
        )}
        <Tile label={t.live.qr}>
          <div className="grid size-full place-content-center bg-muted p-2">
            {svg && <div role="img" aria-label={t.live.qr} data-qr className="w-full overflow-hidden rounded-md bg-white p-1 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />}
          </div>
        </Tile>
      </div>
      <Sheet open={looking} onOpenChange={setLooking}>
        <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto data-[side=bottom]:h-[92svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
            <SheetTitle>{t.preview}</SheetTitle>
            <Button type="button" variant="ghost" size="touch" onClick={() => setLooking(false)}>{t.close}</Button>
          </div>
          {looking && <PagePreview className="min-h-0 flex-1" />}
        </SheetContent>
      </Sheet>
    </>
  );
}
