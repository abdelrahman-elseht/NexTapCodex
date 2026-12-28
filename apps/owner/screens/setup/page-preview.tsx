// Owns the owner's real page inside a setup screen: drawn in the browser from the draft held here (today's setup's
// browser-preview.ts), or the Worker's preview of the saved draft when that cannot be. Excludes the screens around it.
import { useCallback, useMemo, useState } from "react";
import { useBrowserPreview } from "../onboarding/browser-preview";
import { pageSrc, SiteFrame } from "../onboarding/site-frame";
import type { ProfileModel } from "../live-editor/profile-model";
import { guestLanguageOf } from "../live-editor/translations/translation-fields";
import { previewKeys, usePreviewNonce } from "../onboarding/use-preview-nonce";
import { setupCopy } from "./copy";
import { useSetup } from "./step";

/** The language a picture of the page is drawn in: the setup's own when guests can read it, else the one they read. Drawn
 *  in a language guests cannot read, the page loses the About and the service cards, which have no words there. */
export function guestViewer(model: ProfileModel, locale: "en" | "ar"): "en" | "ar" {
  return model.languageSwitch ? locale : guestLanguageOf(model);
}

export function PagePreview({ className = "h-[46svh] min-h-72 rounded-xl border" }: { className?: string }) {
  const { businessId, pageId, locale, model, draft } = useSetup();
  const t = setupCopy(locale);
  const browser = useBrowserPreview({ active: true, model, businessId, pageId });
  const noSave = useCallback(() => Promise.resolve(), []);
  const keys = useMemo(() => previewKeys(model), [model]);
  const preview = usePreviewNonce(true, keys.page, browser.ready ? noSave : draft.flush);
  const viewer = guestViewer(model, locale);
  const target = useMemo(() => ({ businessId, pageId, viewer }), [businessId, pageId, viewer]);
  // the drawn page's own language switch
  const [chosen, setChosen] = useState<{ viewer: string; lang: string } | null>(null);
  const lang = chosen?.viewer === viewer ? chosen.lang : null;
  if (!preview.ready) return <p role="status" className="text-sm text-muted-foreground">{t.loading}</p>;
  return (
    <SiteFrame key={`${preview.nonce}-${lang ?? ""}`} src={pageSrc(target, { nonce: preview.nonce, lang })} draw={browser.ready ? () => browser.draw({ lang, viewer }) : null}
      waiting={browser.pending} onLanguage={(next) => setChosen({ viewer, lang: next })} title={t.preview} loadingLabel={t.loading} className={className} />
  );
}
