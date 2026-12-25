// Owns the owner Pages route: the Edit and Customer view preview iframes, bridge events, the section and card editor
// dialogs, and saving.
// Excludes rendering the public page (the Worker renders it) and per-section field markup (editors/ owns it).
import { useEffect, useRef, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/apps/shared/data-state";
import { labels, ShowPage } from "@/apps/owner/ui";
import type { ContextProps } from "@/apps/owner/types";
import type { BridgeMessage, PreviewRect, SelectContext } from "./bridge-messages";
import type { EditorContext } from "./editors/photo-picker";
import { readOfferHash, type OfferStart } from "./editors/offer-start";
import { ExternalEditor, isExternalSection } from "./editors/external-editor";
import { EditorFooter } from "./editors/editor-footer";
import { clearDone, DoneReport, followDone } from "./editors/done-result";
import { ListOverview } from "./editors/list-overview";
import { SectionEditor, isEditableSection, listTitle, sectionTitle } from "./editors/section-editor";
import { EditorErrorBoundary } from "./editor-error-boundary";
import { Button } from "@/apps/shared/components/ui/button";
import { editValidation } from "./validation";
import { MorphDialog } from "./morph-dialog";
import { ownerPath } from "@/apps/owner/api";
import { PreviewFrame, type PreviewHandle } from "./preview-frame";
import { appendBlankItem, isListSection, moveItem, moveSection, removeItem, setSectionHidden } from "./model-updates";
import { pageCurrency } from "./editors/currency";
import { isMovableSection, type ProfileModel } from "./profile-model";
import { SampleNote } from "./sample-note";
import { OwnerPlanTemplate } from "@/apps/owner/plan-template";
import { TopBar, type PreviewMode } from "./top-bar";
import { useProfileDraft } from "./use-profile-draft";
import { useOrderTimesNotice } from "./order-times-notice";
import { pick } from "./copy";
import { slowPublishText, useSlowPublish } from "@/apps/owner/publish-feedback";

type DialogState = {
  open: boolean;
  section: string;
  index: number | null;
  isNew: boolean;
  origin: PreviewRect | null;
  /** Working copy of the model while the dialog is open; Done saves it. */
  working: ProfileModel;
  /** Catalog product or category id for self-saving editors; null for "add". */
  item: string | null;
  context: SelectContext | null;
  /** True right after a list item was saved; the list window shows a "Saved" line until the owner picks or adds again. */
  saved: boolean;
  /** Contact validation is quiet until a field is blurred/changed or Done is pressed. */
  validationVisible: boolean;
  /** Which opening of a window or card this is: a save that answers late is about that one only. */
  visit: number;
  /** Opened from Sales "What to do": what the offer form starts filled with. */
  offerStart?: OfferStart;
};


export default function LiveEditor({ businessId, pageId, locale, onToggleLocale }: ContextProps & { onToggleLocale: () => void }) {
  const editRef = useRef<PreviewHandle>(null);
  const customerRef = useRef<PreviewHandle>(null);
  const frameBoxRef = useRef<HTMLDivElement>(null);
  const backgroundReloadRef = useRef<number | null>(null);
  const [mode, setMode] = useState<PreviewMode>("edit");
  const [dialog, setDialog] = useState<DialogState | null>(null);
  /** Section ids that show example cards in Edit (from the Edit frame's ready message); Customer view hides them. */
  const [samples, setSamples] = useState<ReadonlySet<string>>(new Set());
  const [editLoaded, setEditLoaded] = useState(false);
  const [customerLoaded, setCustomerLoaded] = useState(false);
  // "Show me the Publish button" (offers): the ring comes on once the window has closed.
  const [ringPublish, setRingPublish] = useState(false);
  const ringAfterClose = useRef(false);
  // The window as it is now, for a save that answers after the owner moved on, and why the last Done did not save.
  const shownRef = useRef<DialogState | null>(null);
  shownRef.current = dialog;
  const visits = useRef(0);
  const [failed, setFailed] = useState<{ visit: number; message: string } | null>(null);
  const draft = useProfileDraft({ businessId, pageId, locale, onDraftChanged: () => reloadPreviews() });
  const slowPublish = useSlowPublish(draft.publishing);
  const { model, commit } = draft;
  // Before the Publish that starts ordering times, one short notice.
  const timesNotice = useOrderTimesNotice({ businessId, pageId, locale, flush: draft.flush, onChangeTimes: () => openSectionFromIssue("order-modes") });
  // Edit shows the page with Edit pills and example content; Customer view is the same draft rendered exactly as the
  // published page renders it (the Worker's ?view=customer), so it can be tapped through like a customer would.
  // Both frames start loading with the page, alongside the draft, and stay mounted: switching views only shows the
  // other frame, so it is instant. Customer view loads once Edit has (or at once if the owner switches first).
  const customerMounted = editLoaded || mode === "customer";
  const visibleLoaded = mode === "customer" ? customerLoaded : editLoaded;

  useEffect(() => () => { if (backgroundReloadRef.current !== null) window.clearTimeout(backgroundReloadRef.current); }, []);
  // A window or a card opening forgets the last Done's answer.
  useEffect(() => { if (dialog?.open) clearDone(); }, [dialog?.open, dialog?.section, dialog?.index]);

  /** After a save: the view on screen reloads now and the other one shortly after, so it is current when switched to. */
  function reloadPreviews() {
    const [shown, other] = mode === "customer" ? [customerRef, editRef] : [editRef, customerRef];
    shown.current?.reload();
    if (backgroundReloadRef.current !== null) window.clearTimeout(backgroundReloadRef.current);
    backgroundReloadRef.current = window.setTimeout(() => { backgroundReloadRef.current = null; other.current?.reload(); }, 800);
  }

  function editFrame(): HTMLIFrameElement | null {
    return frameBoxRef.current?.querySelector<HTMLIFrameElement>('iframe[data-testid="live-editor-preview"]') ?? null;
  }

  /** Converts a rect in preview CSS pixels to viewport pixels, using the iframe's on-screen size. */
  function viewportRect(rect: PreviewRect): PreviewRect | null {
    // Zero-size rects (for example display: contents wrappers) cannot be morphed from; the dialog then fades in.
    if (rect.width <= 0 || rect.height <= 0) return null;
    const frame = editFrame();
    if (!frame) return null;
    const box = frame.getBoundingClientRect();
    const scale = box.width / (frame.contentWindow?.innerWidth || box.width || 1);
    return { x: box.left + rect.x * scale, y: box.top + rect.y * scale, width: rect.width * scale, height: rect.height * scale };
  }

  function openEditor(section: string, index: number | null, origin: PreviewRect | null, working: ProfileModel, isNew: boolean, offerStart?: OfferStart | null) {
    setDialog({ open: true, section, index, isNew, origin, working, item: null, context: null, saved: false, validationVisible: false, visit: ++visits.current, ...(offerStart ? { offerStart } : {}) });
  }

  function handleBridge(message: BridgeMessage) {
    if (message.type === "nextap-editor:ready") {
      setSamples(new Set(message.sections.filter((entry) => entry.sample).map((entry) => entry.id)));
      return;
    }
    if (!model) return;
    if (message.type === "nextap-editor:section") {
      if (!isMovableSection(message.section)) return;
      const next = message.action === "hide" || message.action === "show"
        ? setSectionHidden(model, message.section, message.action === "hide")
        : moveSection(model, message.section, message.action === "move-up" ? -1 : 1);
      // Told like a window's Done, under the toolbar, so a lesson knows the change was saved.
      followDone(commit(next), "page.toolbar");
      return;
    }
    const origin = viewportRect(message.rect);
    // Top picks on the home page are the catalog offers, so a tap there opens the offers editor.
    const external = message.section === "top-picks" ? "catalog-offers" : message.section;
    if (isExternalSection(external)) {
      const item = typeof message.item === "string" ? message.item : null;
      setDialog({ open: true, section: external, index: null, isNew: message.action === "add", origin, working: model, item, context: message.context, saved: false, validationVisible: false, visit: ++visits.current });
      return;
    }
    if (!isEditableSection(message.section)) return;
    const index = typeof message.item === "number" ? message.item : null;
    if (message.action === "add") {
      const appended = appendBlankItem(model, message.section);
      if (appended) openEditor(message.section, appended.index, origin, appended.model, true);
      else openEditor(message.section, null, origin, model, false);
      return;
    }
    openEditor(message.section, index, origin, model, false);
  }

  function closeDialog() {
    setDialog((current) => (current ? { ...current, open: false } : current));
  }

  /** Done waits for the save. Saved: after a list item the window returns to that section's list so the next card needs no
   *  new tap, other sections close. Not saved: the window stays with what was typed and says why, and Done tries again. */
  async function finishDone(save: (content: ProfileModel) => Promise<boolean> = commit): Promise<boolean> {
    if (!dialog) return false;
    const error = editValidation(dialog.section, dialog.working, dialog.index, locale);
    if (error && (dialog.section === "add-contact" || dialog.section === "contact-actions")) {
      setDialog({ ...dialog, validationVisible: true });
      return false;
    }
    setFailed(null);
    const saved = await save(dialog.working);
    const now = shownRef.current;
    // Closed, or another window or card since: the answer is not about it (the page's own notice says a failure).
    if (!now?.open || now.visit !== dialog.visit) return saved;
    if (!saved) setFailed({ visit: now.visit, message: draft.lastFailure() });
    // Typed on while it saved: that is not stored yet, so the window stays for another Done.
    else if (now.working !== dialog.working) return saved;
    else if (isListSection(now.section) && now.index !== null) setDialog({ ...now, index: null, isNew: false, saved: true, validationVisible: false, visit: ++visits.current });
    else closeDialog();
    return saved;
  }

  function deleteCard() {
    if (!dialog || !model || dialog.index === null) return;
    void commit(removeItem(model, dialog.section, dialog.index));
    if (isListSection(dialog.section)) {
      setDialog({ ...dialog, index: null, isNew: false, saved: true, validationVisible: false, visit: ++visits.current });
      return;
    }
    closeDialog();
  }

  /** Scrolls the preview to a section the publish check reported and opens its editor. */
  function openSectionFromIssue(section: string, offerStart?: OfferStart | null) {
    setMode("edit");
    editFrame()?.contentDocument?.querySelector(`[data-edit-section="${section}"]`)?.scrollIntoView({ block: "center" });
    if (model) openEditor(section, null, null, model, false, offerStart);
  }

  // Sales "What to do" sends the owner here to make an offer: `#offers=...` opens the form already filled, once the page is
  // read. A quiet day and hours, or an offer to change, go to the checkout offers (under the charges); two items to a new bundle.
  const pageRead = Boolean(model);
  useEffect(() => {
    const asked = pageRead ? readOfferHash(window.location.hash) : null;
    if (!asked) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    openSectionFromIssue(asked.start?.kind === "day" || asked.start?.kind === "deal" ? "order-charges" : "catalog-offers", asked.start);
  }, [pageRead]);

  const active = dialog;
  const validation = active ? editValidation(active.section, active.working, active.index, locale) : null;
  const contactWindow = active?.section === "add-contact" || active?.section === "contact-actions";
  const activeError = contactWindow && !active?.validationVisible ? null : validation;
  const overview = active !== null && active.index === null && isListSection(active.section);
  const title = active ? (overview ? listTitle(active.section, locale) : sectionTitle(active.section, locale, active.isNew)) : "";

  return (
    <div data-testid="owner-main" data-page="owner-pages" className="-m-4 flex h-[calc(100dvh-var(--nx-bar,0px))] min-h-0 flex-col sm:-m-6 md:h-[calc(100dvh-3.5rem)]">
      <TopBar
        locale={locale}
        title={model?.businessName || labels[locale].pages}
        status={draft.status}
        mode={mode}
        publishing={draft.publishing || timesNotice.checking}
        publishState={draft.publishState}
        disabled={!model}
        onToggleLocale={onToggleLocale}
        onModeChange={setMode}
        onPublish={() => void timesNotice.guard(() => void draft.publish())}
        ringPublish={ringPublish}
        onRingDone={() => setRingPublish(false)}
      />
      <div className="relative flex min-h-0 flex-1 justify-center md:pb-4">
        {slowPublish && (
          <p role="status" className="absolute inset-x-3 top-2 z-10 rounded-lg bg-background/95 px-3 py-2 text-sm shadow ring-1 ring-foreground/10">{slowPublishText(locale)}</p>
        )}
        {draft.publishIssue && (
          <div role="alert" className="absolute inset-x-3 top-2 z-10 grid gap-2 rounded-lg bg-background p-3 text-sm shadow ring-1 ring-foreground/10">
            <p>{draft.publishIssue.message}</p>
            {draft.publishIssue.missingSections.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {draft.publishIssue.missingSections.map((section) => (
                  <Button key={section} type="button" variant="outline" className="min-h-11" onClick={() => openSectionFromIssue(section)}>
                    {sectionTitle(section, locale, false)}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
        {draft.notice && (
          <div role="status" aria-live="polite" className="absolute inset-x-3 top-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-background/95 px-3 py-2 text-sm shadow ring-1 ring-foreground/10">
            <span className="min-w-0 flex-1">{draft.notice}</span>
            {draft.liveUrl && (
              <a href={draft.liveUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
                {pick(locale, "Open the live page", "افتح الصفحة المنشورة")}
              </a>
            )}
            {draft.conflict ? (
              <>
                <Button type="button" size="sm" onClick={() => void draft.keepMine()}>{pick(locale, "Keep my change", "احتفظ بتعديلي")}</Button>
                <Button type="button" variant="outline" size="sm" onClick={draft.takeLatest}>{pick(locale, "Use the other version", "استخدم النسخة الأخرى")}</Button>
              </>
            ) : (
              <Button type="button" variant="ghost" size="sm" onClick={draft.dismissNotice}>
                {pick(locale, "Close", "إغلاق")}
              </Button>
            )}
          </div>
        )}
        {draft.loadError ? (
          <div className="flex flex-1 items-center justify-center p-4">
            <ErrorState error={{ code: "draft_load_failed", message: draft.loadError.message }} onRetry={() => void draft.reload()} />
          </div>
        ) : !draft.loading && !model ? (
          <div className="flex flex-1 items-center justify-center p-4">
            <EmptyState
              title={pick(locale, "No editable page", "لا توجد صفحة قابلة للتحرير")}
              description={pick(locale, "Ask an administrator to assign a page with a profile.", "اطلب من المسؤول تعيين صفحة تحتوي على ملف تعريف.")}
            />
          </div>
        ) : (
          <div className="flex min-h-0 w-full flex-1 flex-col md:w-[390px] md:flex-none">
            <OwnerPlanTemplate key={businessId} businessId={businessId} locale={locale} />
            <SampleNote
              locale={locale}
              mode={mode}
              samples={samples}
              onAdd={(section) => openSectionFromIssue(section)}
            />
            {mode === "edit" && (
              // Page-wide words that no single section owns: renamed titles and buttons, and where Book now sends guests.
              <div className="flex shrink-0 flex-wrap gap-2 px-3 pb-2 md:px-1" data-testid="live-editor-page-words">
                <Button type="button" variant="outline" size="sm" data-help="pages.labels" className="min-h-11" onClick={() => openSectionFromIssue("page-labels")}>
                  {sectionTitle("page-labels", locale, false)}
                </Button>
                <Button type="button" variant="outline" size="sm" data-help="pages.messages" className="min-h-11" onClick={() => openSectionFromIssue("visitor-messages")}>
                  {sectionTitle("visitor-messages", locale, false)}
                </Button>
                <ShowPage />
              </div>
            )}
            <div
              ref={frameBoxRef}
              data-help="pages.preview"
              className="relative min-h-0 flex-1 overflow-hidden bg-background md:max-h-[844px] md:rounded-[2.5rem] md:border md:shadow-xl"
            >
              <PreviewFrame
                ref={editRef}
                src={ownerPath(businessId, pageId, `/preview?ui=${locale}`)}
                title={pick(locale, "Your page, ready to edit", "صفحتك جاهزة للتعديل")}
                hidden={mode !== "edit"}
                onLoaded={() => setEditLoaded(true)}
                onMessage={handleBridge}
              />
              {customerMounted && (
                <PreviewFrame
                  ref={customerRef}
                  src={ownerPath(businessId, pageId, "/preview?view=customer")}
                  title={pick(locale, "Your page as customers will see it", "صفحتك كما سيراها العملاء")}
                  hidden={mode !== "customer"}
                  testId="live-editor-customer-preview"
                  onLoaded={() => setCustomerLoaded(true)}
                  onMessage={() => undefined}
                />
              )}
              {(!visibleLoaded || draft.loading) && (
                <div className="absolute inset-0 flex items-center justify-center bg-background p-4">
                  <LoadingState label={pick(locale, "Loading your page", "جارٍ تحميل صفحتك")} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {active && model && (
        <MorphDialog
          open={active.open}
          origin={active.origin}
          title={title}
          locale={locale}
          onRequestClose={closeDialog}
          onClosed={() => {
            setDialog(null);
            if (ringAfterClose.current) { ringAfterClose.current = false; setRingPublish(true); }
            else editFrame()?.focus();
          }}
        >
          {isExternalSection(active.section) ? (
            <ExternalEditor
              section={active.section}
              ctx={{ businessId, pageId, locale, currency: pageCurrency(model), presetId: draft.draft?.businessTypePresetId ?? null, ...(model.orderDeals ? { orderDeals: model.orderDeals as NonNullable<EditorContext["orderDeals"]> } : {}), ...(active.offerStart ? { offerStart: active.offerStart } : {}) }}
              item={active.item}
              context={active.context}
              onDraftRevision={draft.adoptDraftRevision}
              onOpenSection={openSectionFromIssue}
              // A save that answers after its window was closed must not close the one open now.
              onSaved={() => { if (shownRef.current?.visit === active.visit) closeDialog(); reloadPreviews(); }}
              onChanged={reloadPreviews}
              onShowPublish={() => { ringAfterClose.current = true; closeDialog(); }}
              onCancel={closeDialog}
            />
          ) : (
          <>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            {overview && active.saved && (
              <p role="status" className="mb-3 text-sm font-medium text-primary">{pick(locale, "Saved", "تم الحفظ")}</p>
            )}
            {overview ? (
              <ListOverview
                ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null }}
                model={model}
                section={active.section}
                sample={samples.has(active.section)}
                onPick={(index) => setDialog({ ...active, index, isNew: false, working: model, saved: false, validationVisible: false, visit: ++visits.current })}
                onMove={(index, step) => void commit(moveItem(model, active.section, index, step))}
                onAdd={() => {
                  const appended = appendBlankItem(model, active.section);
                  if (appended) setDialog({ ...active, index: appended.index, isNew: true, working: appended.model, saved: false, validationVisible: false, visit: ++visits.current });
                }}
              />
            ) : (
              <EditorErrorBoundary locale={locale} resetKey={`${active.section}-${active.index ?? "section"}`}>
                <SectionEditor
                  key={`${active.section}-${active.index ?? "section"}-${active.isNew ? "new" : "saved"}`}
                  section={active.section}
                  ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null, ...(active.offerStart ? { offerStart: active.offerStart } : {}) }}
                  model={active.working}
                  index={active.index}
                  onChange={(working) => setDialog({ ...active, working, ...(contactWindow ? { validationVisible: true } : {}) })}
                  onFieldTouched={() => setDialog({ ...active, validationVisible: true })}
                />
              </EditorErrorBoundary>
            )}
          </div>
          {overview ? (
            <EditorFooter key={active.visit} locale={locale} error={null} canDelete={false} onCancel={closeDialog} onDone={closeDialog} onDelete={() => undefined} />
          ) : (
            <EditorFooter
              key={active.visit}
              locale={locale}
              error={activeError}
              failure={failed?.visit === active.visit ? {
                message: failed.message,
                // Saved elsewhere meanwhile: Done alone cannot get past it, the owner says which version stays.
                ...(draft.conflict ? { choices: [
                  { label: pick(locale, "Keep my change", "احتفظ بتعديلي"), onPress: () => finishDone(draft.keepMine) },
                  { label: pick(locale, "Use the other version", "استخدم النسخة الأخرى"), onPress: () => { draft.takeLatest(); closeDialog(); } },
                ] } : {}),
              } : null}
              canDelete={active.index !== null && !active.isNew}
              onCancel={closeDialog}
              onDone={() => finishDone()}
              onDelete={deleteCard}
            />
          )}
          </>
          )}
        </MorphDialog>
      )}
      {timesNotice.sheet}
      <DoneReport />
    </div>
  );
}
