// The checkpoint that ends part 1 (piece F of docs/specs/ui-refactor/ONBOARDING.md): the page as a phone shows it (a
// press opens it in full), "Move or hide parts" and "Today's news". The publishing itself, "change anything again" and
// what follows are the frame's (checkpoint.tsx). The rows open ready-arrange.tsx and ready-news.tsx.
import { useCallback, useMemo, useState } from "react";
import { ArrowUpDown, Megaphone } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { pick } from "@/apps/owner/screens/live-editor/copy";
import { isMovableSection } from "@/apps/owner/screens/live-editor/profile-model";
import { standingIn } from "@/apps/owner/screens/live-editor/news/standing";
import { languagesShown } from "@/apps/owner/screens/live-editor/translations/language-view";
import { useBrowserPreview } from "../../onboarding/browser-preview";
import { pageSrc, ScaledSiteFrame } from "../../onboarding/site-frame";
import { previewKeys, usePreviewNonce } from "../../onboarding/use-preview-nonce";
import { Checkpoint } from "../checkpoint";
import { setupCopy } from "../copy";
import { guestViewer, PagePreview } from "../page-preview";
import { useSetup } from "../step";
import { PHONE_PAGE_HEIGHT, PhoneFrame } from "./phone-frame";
import { ReadyArrange } from "./ready-arrange";
import { ReadyNews } from "./ready-news";
import { SetupRow } from "./setup-row";

/** The top of the real page at a phone's shape, still; pressing it opens the whole page to scroll. */
function PhonePicture({ onPress }: { onPress: () => void }) {
  const { businessId, pageId, locale, model, draft } = useSetup();
  const t = setupCopy(locale);
  const browser = useBrowserPreview({ active: true, model, businessId, pageId });
  const noSave = useCallback(() => Promise.resolve(), []);
  const keys = useMemo(() => previewKeys(model), [model]);
  const preview = usePreviewNonce(true, keys.page, browser.ready ? noSave : draft.flush);
  const viewer = guestViewer(model, locale);
  const target = { businessId, pageId, viewer };
  return (
    <PhoneFrame label={pick(locale, "Scroll through my page", "تصفّح صفحتي")} onPress={onPress}>
      <ScaledSiteFrame key={preview.nonce} src={pageSrc(target, { nonce: preview.nonce })} draw={browser.ready ? () => browser.draw({ viewer }) : null}
        waiting={browser.pending || !preview.ready} title={t.preview} loadingLabel={t.loading} height={PHONE_PAGE_HEIGHT} />
    </PhoneFrame>
  );
}

export default function Screen() {
  const { locale, model } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const words = setupCopy(locale);
  const [open, setOpen] = useState<"page" | "parts" | "news" | null>(null);
  const hidden = (model.hiddenSections ?? []).filter(isMovableSection).length;
  const languages = languagesShown(model);
  const news = standingIn(model, languages.includes(locale) ? locale : languages[0]!).trim();

  return (
    <>
      <Checkpoint preview={<PhonePicture onPress={() => setOpen("page")} />}>
        <li className="border-b">
          <SetupRow testId="parts" help="tour.setup.ready.parts" icon={ArrowUpDown} title={t("Move or hide parts", "رتّب الأجزاء أو أخفِها")}
            sub={hidden ? t(`${hidden} hidden`, `المخفي: ${hidden}`) : t("All shown", "كلها ظاهرة")} onPress={() => setOpen("parts")} />
        </li>
        <li className="border-b">
          <SetupRow testId="news" help="tour.setup.ready.news" icon={Megaphone} title={t("Today's news", "خبر اليوم")} sub={news || t("Nothing yet", "لا يوجد خبر")} onPress={() => setOpen("news")} />
        </li>
      </Checkpoint>
      <Sheet open={open === "page"} onOpenChange={(next) => { if (!next) setOpen(null); }}>
        <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto data-[side=bottom]:h-[92svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
            <SheetTitle>{words.preview}</SheetTitle>
            <Button type="button" variant="ghost" size="touch" onClick={() => setOpen(null)}>{words.close}</Button>
          </div>
          {open === "page" && <PagePreview className="min-h-0 flex-1" />}
        </SheetContent>
      </Sheet>
      {open === "parts" && <ReadyArrange onClose={() => setOpen(null)} />}
      <ReadyNews open={open === "news"} onClose={() => setOpen(null)} />
    </>
  );
}
