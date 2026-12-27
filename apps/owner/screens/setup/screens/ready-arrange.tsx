// "Move or hide parts" from the checkpoint: the page editor's own pressed page (live-editor/arrange/) over the setup. A
// press frames a part and offers Move up, Move down, Hide and Change; "Change" goes to the setup screen that holds it.
// Excludes what is drawn inside the page (the editor bridge) and how a move is made (use-arrange.ts).
import { useEffect, useRef, useState } from "react";
import { ownerPath } from "@/apps/owner/api";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { LoadingState } from "@/apps/shared/data-state";
import { ArrangeHeader, ArrangeToast } from "@/apps/owner/screens/live-editor/arrange/arrange-bar";
import { useArrange } from "@/apps/owner/screens/live-editor/arrange/use-arrange";
import type { BridgeMessage } from "@/apps/owner/screens/live-editor/bridge-messages";
import { pick } from "@/apps/owner/screens/live-editor/copy";
import { PreviewFrame, type PreviewHandle } from "@/apps/owner/screens/live-editor/preview-frame";
import { screensFor, type SetupPlan, type SetupScreen } from "../flow";
import { guestViewer } from "../page-preview";
import { useSetup } from "../step";

/** The screen that holds each part of the page. A part without one here (the news) has its own window on the checkpoint. */
const HOLDS: Record<string, SetupScreen> = {
  "profile-hero": "cafe", "add-contact": "words", "contact-actions": "reach", services: "services", reviews: "place", about: "place", gallery: "place",
  "social-links": "reach", "opening-hours": "hours", branches: "reach", faq: "questions", "payment-options": "reach", wifi: "reach", "profile-footer": "words",
  "visitor-messages": "words", "page-labels": "words", "top-picks": "offers", "catalog-offers": "offers", "catalog-products": "prices", "catalog-categories": "sections",
  "order-modes": "ways", "order-charges": "bill",
};
export const screenHolding = (section: string, plan: SetupPlan): SetupScreen | null => {
  const screen = HOLDS[section];
  return screen && screensFor(plan).includes(screen) ? screen : null;
};

export function ReadyArrange({ onClose }: { onClose: () => void }) {
  const setup = useSetup();
  const { businessId, pageId, locale, model, plan, draft, update, save } = setup;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const frame = useRef<PreviewHandle>(null);
  const arrange = useArrange({ frame, model, status: draft.status, update: async (change) => { update(change); return true; } });
  // the page is drawn by the Worker from the saved draft, so what is waiting goes first; `viewer` draws it in the setup's
  // language when guests can read it
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const flush = useRef(draft.flush);
  flush.current = draft.flush;
  useEffect(() => {
    let current = true;
    void flush.current().finally(() => { if (current) setSaved(true); });
    return () => { current = false; };
  }, []);
  function close() { onClose(); void save(); }

  function handle(message: BridgeMessage) {
    if (message.type === "nextap-editor:ready") { arrange.ready(message.panel); return; }
    if (message.type === "nextap-editor:panel") return arrange.switched(message.panel);
    if (message.type === "nextap-editor:section") return arrange.press(message.section, message.action, message.past);
    const screen = screenHolding(message.section, plan);
    if (screen) { onClose(); setup.go(screen); }
  }

  return (
    <Sheet open onOpenChange={(next) => { if (!next) close(); }}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto flex data-[side=bottom]:h-[100svh] w-full max-w-xl flex-col gap-0 p-0" data-ready-arrange>
        <SheetTitle className="sr-only">{t("Move or hide parts", "رتّب الأجزاء أو أخفِها")}</SheetTitle>
        <ArrangeHeader locale={locale} panel={arrange.panel} emptyMenu={false} onBack={close} />
        <div className="relative min-h-0 flex-1">
          {saved && <PreviewFrame ref={frame} src={ownerPath(businessId, pageId, `/preview?ui=${locale}&real=1&viewer=${guestViewer(model, locale)}`)} title={t("Your page, ready to change", "صفحتك جاهزة للتعديل")}
            onLoaded={() => setLoaded(true)} onMessage={handle} />}
          {!loaded && <div className="absolute inset-0 flex items-center justify-center bg-background p-4"><LoadingState label={t("Loading your page", "جارٍ تحميل صفحتك")} /></div>}
          <ArrangeToast locale={locale} last={arrange.last} status={draft.status} onUndo={arrange.undo} onRetry={() => void draft.commit(model)} />
        </div>
        {draft.conflict && (
          <div role="alert" className="grid gap-2 border-t p-3 text-center text-sm">
            <p>{t("The page was changed somewhere else.", "تغيّرت الصفحة من مكان آخر.")}</p>
            <Button type="button" size="touch" onClick={close}>{t("Close", "إغلاق")}</Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
