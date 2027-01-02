// Owns the owner Pages route: the Edit and Customer view preview iframes, bridge events, the section and card editor
// dialogs, and saving.
// Excludes rendering the public page (the Worker renders it) and per-section field markup (editors/ owns it).
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/apps/shared/data-state";
import type { ContextProps } from "@/apps/owner/types";
import type { BridgeMessage, PreviewRect, SelectContext } from "./bridge-messages";
import type { EditorContext } from "./editors/photo-picker";
import { readOfferHash, type OfferStart } from "./editors/offer-start";
import { ExternalEditor, isExternalSection } from "./editors/external-editor";
import { EditorFooter } from "./editors/editor-footer";
import { clearDone, DoneReport } from "./editors/done-result";
import { ListOverview } from "./editors/list-overview";
import { SectionEditor, isEditableSection, listTitle, sectionTitle } from "./editors/section-editor";
import { EditorErrorBoundary } from "./editor-error-boundary";
import { Button } from "@/apps/shared/components/ui/button";
import { lacksNumber, needNumberText } from "./publish";
import { editValidation } from "./validation";
import { MorphDialog } from "./morph-dialog";
import { useCloseWarning, useLeaveAsk } from "./leave-ask";
import { uploadsInFlight } from "./fresh-uploads";
import { TourButton } from "@/apps/owner/ui";
import { ownerPath } from "@/apps/owner/api";
import { PreviewFrame, type PreviewHandle } from "./preview-frame";
import { appendBlankItem, isListSection, moveItem, removeItem } from "./model-updates";
import { pageCurrency } from "./editors/currency";
import type { ProfileModel } from "./profile-model";
import { SampleNote } from "./sample-note";
import { TopBar } from "./top-bar";
import { previewMenu, type PreviewMenu } from "./menu-hour/preview-menu";
import type { HoursContent } from "@/apps/owner/screens/catalog/menu-times/day";
import { useProfileDraft } from "./use-profile-draft";
import { useOrderTimesNotice } from "./order-times-notice";
import { pick } from "./copy";
import { saveDaysLabel } from "./editors/hours-days";
import { slowPublishText, useSlowPublish } from "@/apps/owner/publish-feedback";
import { PageHome } from "./home/page-home";
import { PagePublishBar } from "./home/publish-bar";
import type { PageView } from "./home/page-view";
import { IdentityScreen } from "./identity/identity-screen";
import { PhotosScreen } from "./photos/photos-screen";
import { ListScreen } from "./lists/list-screen";
import { CheckoutOffersScreen } from "./checkout-offers/offers-screen";
import { isListView } from "./lists/list-kinds";
import { AboutScreen } from "./about/about-screen";
import { NewsScreen } from "./news/news-screen";
import { useReplaceOldNews } from "./news/use-replace-old-news";
import { mayUse, type Access } from "@/apps/owner/destinations";
import { OrderingScreen, type OrderingAsk } from "./ordering/ordering-screen";
import { MayPublish } from "./question-screen/question-screen";
import { WifiScreen } from "./wifi/wifi-screen";
import { wifiWrites } from "./wifi/wifi-writes";
import { ArrangeHeader, ArrangeToast } from "./arrange/arrange-bar";
import { useArrange } from "./arrange/use-arrange";
import { ContactScreen, contactViewOf, isContactView } from "./contact/contact-screen";
import { isLookView, LookScreens } from "./look/look-screens";
import { useStyleChoice } from "./look/use-style-choice";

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
  /** Opening hours: how many days are picked, said on the window's button. */
  days?: number;
  /** Opening hours opened for today: the special days are open. */
  special?: boolean;
};

const HourSlider = lazy(() => import("./menu-hour/hour-slider"));

/** Parts with a screen of their own instead of a window. */
const SCREEN_OF: Partial<Record<string, PageView>> = { update: "news", about: "about", wifi: "wifi", "order-modes": "ordering", "order-charges": "checkout-offers" };
const OWN_SCREENS: ReadonlySet<PageView> = new Set(["identity", "photos", "checkout-offers", "news", "about", "wifi", "wifi-ask", "ordering", "ordering-delivery", "ordering-tax", "ordering-service", "ordering-times", "ordering-remote"]);

type Props = ContextProps & {
  onToggleLocale: () => void;
  /** The open part, when the address holds it (home/pages-route.tsx); without it the screen keeps it itself. */
  view?: PageView;
  onView?: (view: PageView | "back") => void;
  onProducts?: () => void;
  /** A team member's switches on this page; null or nothing for the owner. */
  access?: Access;
};

/** The "Page style and words" screen a part of the page opens. */
const lookViewOf = (section: string) => (section === "page-labels" ? "words" : section === "visitor-messages" ? "messages" : null);

export default function LiveEditor({ businessId, pageId, locale, onToggleLocale, view: addressView, onView, onProducts, access = null }: Props) {
  const editRef = useRef<PreviewHandle>(null);
  const customerRef = useRef<PreviewHandle>(null);
  const frameBoxRef = useRef<HTMLDivElement>(null);
  const backgroundReloadRef = useRef<number | null>(null);
  const [ownView, setOwnView] = useState<PageView>("home");
  const view = addressView ?? ownView;
  const setView = onView ?? ((next: PageView | "back") => setOwnView(next === "back" ? "home" : next));
  /** The page itself is on screen (to edit on it, or as customers see it); otherwise one of the lists is. */
  const onPage = view === "edit" || view === "see";
  /** "edit": the page to press on, with Edit pills and example content. "customer": as customers will see it. */
  const mode = view === "see" ? "customer" : "edit";
  const [savedSection, setSavedSection] = useState<string | null>(null);
  const style = useStyleChoice(businessId);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  /** Section ids that show example cards in Edit (from the Edit frame's ready message); Customer view hides them. */
  const [samples, setSamples] = useState<ReadonlySet<string>>(new Set());
  const [editLoaded, setEditLoaded] = useState(false);
  const [customerLoaded, setCustomerLoaded] = useState(false);
  /** The menu times of the page Customer view shows, read at each load; null on a page without them. */
  const [seenTimes, setSeenTimes] = useState<PreviewMenu | null>(null);
  // "Show me the Publish button" (offers): the ring comes on once the window has closed.
  const [ringPublish, setRingPublish] = useState(false);
  const ringAfterClose = useRef(false);
  // The window as it is now, for a save that answers after the owner moved on, and why the last Done did not save.
  const shownRef = useRef<DialogState | null>(null);
  shownRef.current = dialog;
  const visits = useRef(0);
  const [failed, setFailed] = useState<{ visit: number; message: string } | null>(null);
  const draft = useProfileDraft({ businessId, pageId, locale, onDraftChanged: () => reloadPreviews(arrange.needsLoad()) });
  const slowPublish = useSlowPublish(draft.publishing);
  const { model, commit } = draft;
  // The screens that save by themselves change the page as it is when the change lands, such as after a long upload.
  const latestModel = useRef(model);
  latestModel.current = model;
  const updateModel = (change: (current: ProfileModel) => ProfileModel) => {
    if (!latestModel.current) return Promise.resolve(false);
    return commit(latestModel.current = change(latestModel.current));
  };
  const arrange = useArrange({ frame: editRef, model: model ?? null, status: draft.status, update: updateModel });
  // Leaving the pressed page lets go of the pressed part and its Undo line.
  useEffect(() => {
    if (view === "edit") return;
    editRef.current?.post({ type: "nextap-editor:unpick" });
    arrange.forget();
  }, [view]);
  /** The card a list screen opens with, when the owner pressed it on the page. */
  const [listStart, setListStart] = useState<number | "new" | undefined>(undefined);
  /** "+ Add" pressed on the page: the numbers and links screen opens on its add box. */
  const [adding, setAdding] = useState(false);
  /** The row "Name, logo and cover" opens on, when Photos sends the owner there for the cover. */
  const [identityStart, setIdentityStart] = useState<"cover" | undefined>(undefined);
  /** What Sales asked "Offers at checkout" to open with. */
  const [checkoutStart, setCheckoutStart] = useState<OfferStart | undefined>(undefined);
  // Before the Publish that starts ordering times, one short notice.
  const timesNotice = useOrderTimesNotice({ businessId, pageId, locale, flush: draft.flush, onChangeTimes: () => setView("ordering-times") });
  // Edit shows the page with Edit pills and example content; Customer view is the same draft rendered exactly as the
  // published page renders it (the Worker's ?view=customer), so it can be tapped through like a customer would.
  // Both frames start loading with the page, alongside the draft, and stay mounted: opening either view only shows its
  // frame, so it is instant. Customer view loads once Edit has (or at once if the owner opens it first).
  const customerMounted = editLoaded || mode === "customer";
  const visibleLoaded = mode === "customer" ? customerLoaded : editLoaded;
  /** The hour slider stands over "See my page": the preview keeps a usable height and a short screen scrolls under the slider. */
  const hourShown = view === "see" && Boolean(seenTimes && model);

  useEffect(() => () => { if (backgroundReloadRef.current !== null) window.clearTimeout(backgroundReloadRef.current); }, []);
  // A window or a card opening forgets the last Done's answer.
  useEffect(() => { if (dialog?.open) clearDone(); }, [dialog?.open, dialog?.section, dialog?.index]);

  /** After a save: the view on screen reloads now and the other one shortly after, so it is current when switched to. The
   *  editing view is left as it is when it already shows the change (`edit` false). */
  function reloadPreviews(edit = true) {
    if (edit) arrange.needsLoad();
    else {
      customerRef.current?.reload();
      return;
    }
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

  /** A list of cards has a screen of its own. */
  function openList(section: PageView, card?: number | "new") {
    setListStart(card);
    setView(section);
  }

  /** A list row's window: the part's editor, or its list of cards. */
  function openPart(section: string, offerStart?: OfferStart | null) {
    if (!model) return;
    if (isListView(section)) return openList(section);
    const screen = SCREEN_OF[section];
    if (screen) return setView(screen);
    const contact = contactViewOf(section);
    if (contact) return setView(contact);
    const look = lookViewOf(section);
    if (look) return setView(look);
    if (isExternalSection(section)) {
      setDialog({ open: true, section, index: null, isNew: false, origin: null, working: model, item: null, context: null, saved: false, validationVisible: false, visit: ++visits.current, ...(offerStart ? { offerStart } : {}) });
      return;
    }
    openEditor(section, null, null, model, false, offerStart);
  }

  function handleBridge(message: BridgeMessage) {
    if (message.type === "nextap-editor:ready") {
      setSamples(new Set(message.sections.filter((entry) => entry.sample).map((entry) => entry.id)));
      arrange.ready(message.panel);
      return;
    }
    if (message.type === "nextap-editor:panel") return arrange.switched(message.panel);
    if (!model) return;
    if (message.type === "nextap-editor:section") return arrange.press(message.section, message.action, message.past);
    // Wi-Fi setup is the owner's alone: for a team member a press on it does nothing, as on any part with nothing to change.
    if (message.section === "wifi" && !mayUse("wifi", access)) return;
    // The cart's summary lines are answered on the ordering screen; the offers have their row there.
    const screen = message.section === "order-charges" ? "ordering" : SCREEN_OF[message.section];
    if (screen) return setView(screen);
    const origin = viewportRect(message.rect);
    // Top picks on the home page are the catalog offers, so a tap there opens the offers editor.
    const external = message.section === "top-picks" ? "catalog-offers" : message.section;
    if (isExternalSection(external)) {
      const item = typeof message.item === "string" ? message.item : null;
      setDialog({ open: true, section: external, index: null, isNew: message.action === "add", origin, working: model, item, context: message.context, saved: false, validationVisible: false, visit: ++visits.current });
      return;
    }
    if (message.section === "profile-hero") return setView("identity");
    if (message.section === "gallery") return setView("photos");
    const look = lookViewOf(message.section);
    if (look) return setView(look);
    if (isListView(message.section)) return openList(message.section, message.action === "add" ? "new" : typeof message.item === "number" ? message.item : undefined);
    const contact = contactViewOf(message.section);
    if (contact) { setAdding(message.action === "add"); return setView(contact); }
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

  // The window's X, edge and Escape ask first when typed changes would be lost.
  const leave = useLeaveAsk(dialog, model ?? null, locale, closeDialog);
  // A save that failed or is on its way, and a photo still uploading, would be lost by a reload or a closed tab.
  useCloseWarning(() => draft.status === "saving" || draft.hasUnsaved() || uploadsInFlight() > 0);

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
    if (saved) setSavedSection(dialog.section);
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
    if (section === "profile-hero") return setView("identity");
    if (section === "gallery") return setView("photos");
    if (isListView(section)) return openList(section);
    const screen = SCREEN_OF[section];
    if (screen) return setView(screen);
    // A missing number is fixed where numbers are typed, not on the saved contact's screen.
    const contact = section === "add-contact" ? "contact" : contactViewOf(section);
    if (contact) return setView(contact);
    const look = lookViewOf(section);
    if (look) return setView(look);
    if (onPage) {
      setView("edit");
      editFrame()?.contentDocument?.querySelector(`[data-edit-section="${section}"]`)?.scrollIntoView({ block: "center" });
    }
    openPart(section, offerStart);
  }

  /** A part with a screen of its own, drawn in place of the first screen and its lists. */
  const ownScreen = !onPage && (OWN_SCREENS.has(view) || isListView(view) || isContactView(view) || isLookView(view)) && model && !draft.loadError ? view : null;
  const publishNow = () => void timesNotice.guard(() => void draft.publish());
  /** The server refuses a helper without "Publish changes", so they get no Publish (as on "Today's news"). */
  const canPublish = !access || access.has("page:publish");
  /** What a question screen saves into the draft with. */
  const profileSaving = { onCommit: commit, status: draft.status };
  const screenCtx = { businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null };
  const oldNews = useReplaceOldNews({ ctx: screenCtx, model, unpublished: draft.unpublished, published: draft.publishState === "published",
    allowed: !access || (access.has("schedule:manage") && access.has("page:publish")) });
  /** A self-saving editor wrote something customers do not see yet. */
  const externalSaved = (section: string) => { setSavedSection(section); draft.markUnpublished(); };

  // Sales "What to do" sends the owner here to make an offer: `#offers=...` opens the form already filled, once the page is
  // read. A quiet day and hours, or an offer to change, go to the checkout offers (under the charges); two items to a new bundle.
  const pageRead = Boolean(model);
  useEffect(() => {
    const asked = pageRead ? readOfferHash(window.location.hash) : null;
    if (!asked) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    if (asked.start?.kind === "day" || asked.start?.kind === "deal") { setCheckoutStart(asked.start); setView("checkout-offers"); return; }
    openSectionFromIssue("catalog-offers", asked.start);
  }, [pageRead]);

  const active = dialog;
  const validation = active ? editValidation(active.section, active.working, active.index, locale) : null;
  const contactWindow = active?.section === "add-contact" || active?.section === "contact-actions";
  const activeError = contactWindow && !active?.validationVisible ? null : validation;
  const overview = active !== null && active.index === null && isListSection(active.section);
  const title = active ? (overview ? listTitle(active.section, locale) : sectionTitle(active.section, locale, active.isNew)) : "";

  /** The bar under the first screen, its lists and the screens that save by themselves. */
  const publishBar = (more: { onUndo?: (() => void) | undefined; onRetry?: (() => void) | undefined; savedText?: string | undefined; extra?: ReactNode; problemOnly?: boolean } = {}) => (
    <PagePublishBar locale={locale} status={draft.status} waiting={draft.unpublished} neverPublished={draft.draft?.publishedRevision === null && draft.publishState !== "published"}
      savedSection={savedSection} publishing={draft.publishing || timesNotice.checking} slow={slowPublish} publishState={draft.publishState}
      canPublish={canPublish} ring={ringPublish} onRingDone={() => setRingPublish(false)}
      // the refusal for a missing number goes away as soon as one is added
      issue={model && !lacksNumber(model) && draft.publishIssue?.message === needNumberText(locale) ? null : draft.publishIssue}
      notice={draft.notice} conflict={draft.conflict} liveUrl={draft.liveUrl} onPublish={publishNow} onOpen={openSectionFromIssue}
      before={model && lacksNumber(model) ? needNumberText(locale) : undefined}
      onKeepMine={() => void draft.keepMine()} onTakeLatest={draft.takeLatest} onDismiss={draft.dismissNotice}
      onRetry={model ? () => void commit(model) : undefined} {...more} />
  );

  /** For a question screen: why the draft did not save, and the choices after another phone changed the page. */
  const draftTrouble = () => (draft.status === "error" || draft.conflict ? publishBar({ problemOnly: true, onRetry: () => { if (latestModel.current) void commit(latestModel.current); } }) : undefined);

  return (
    <div data-testid="owner-main" data-page="owner-pages" data-help="pages.screen" className="relative -m-4 flex h-[calc(100dvh-var(--nx-bar,0px))] min-h-0 flex-col sm:-m-6 md:h-[calc(100dvh-3.5rem)]">
      {ownScreen === "identity" && model && (
        <IdentityScreen start={identityStart} unsaved={draft.hasUnsaved} ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null }} model={model} onCommit={commit}
          onBack={() => { setIdentityStart(undefined); setView("back"); }}
          bar={(saved) => publishBar({ ...saved, onRetry: () => void commit(model) })} />
      )}
      {ownScreen === "photos" && model && (
        <PhotosScreen ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null }} model={model} update={updateModel}
          onBack={() => setView("back")} onCover={() => { setIdentityStart("cover"); setView("identity"); }} publishShown={draft.unpublished} troubled={draft.status === "error" || draft.conflict}
          bar={(saved) => publishBar({ ...saved, onRetry: () => void commit(model) })} />
      )}
      {ownScreen === "checkout-offers" && model && (
        <CheckoutOffersScreen ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null, ...(draft.draft?.timezone ? { timeZone: draft.draft.timezone } : {}) }} model={model} update={updateModel}
          start={checkoutStart} onSaved={() => setSavedSection("order-charges")} onBack={() => { setCheckoutStart(undefined); setView("back"); }} troubled={draft.status === "error" || draft.conflict}
          bar={(saved) => publishBar({ ...saved, onRetry: () => void commit(model) })} />
      )}
      {ownScreen && isListView(ownScreen) && model && (
        <ListScreen key={ownScreen} section={ownScreen} start={listStart} pageUnsaved={draft.hasUnsaved} ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null }} model={model} update={updateModel}
          onSaved={() => setSavedSection(ownScreen)} onBack={() => { setListStart(undefined); setView("back"); }} publishShown={draft.unpublished} troubled={draft.status === "error" || draft.conflict}
          bar={(saved) => publishBar({ ...saved, onRetry: () => void commit(model) })} />
      )}
      {ownScreen === "news" && model && (
        <NewsScreen ctx={screenCtx} model={model} saving={{ ...profileSaving, onSaved: () => setSavedSection("update") }} trouble={draftTrouble()} access={access}
          pageZone={draft.draft?.timezone} onBack={() => setView("back")}
          onOpenHours={() => setDialog({ open: true, section: "opening-hours", index: null, isNew: false, origin: null, working: latestModel.current ?? model, item: null, context: null, saved: false, validationVisible: false, visit: ++visits.current, special: true })}
          publish={{ run: publishNow, state: draft.publishState, publishing: draft.publishing || timesNotice.checking, slow: slowPublish, unpublished: draft.unpublished,
            neverPublished: draft.draft?.publishedRevision === null && draft.publishState !== "published", issue: draft.publishIssue, live: draft.liveUpdate, onOpen: openSectionFromIssue }} old={oldNews} />
      )}
      <MayPublish.Provider value={canPublish}>
      {ownScreen === "about" && model && (
        <AboutScreen ctx={screenCtx} model={model} saving={profileSaving} trouble={draftTrouble()} onBack={() => setView("back")} onSaved={() => setSavedSection("about")}
          onLanguage={() => setView("language")} />
      )}
      {ownScreen?.startsWith("wifi") && model && (
        <WifiScreen ctx={screenCtx} model={model} writes={wifiWrites(draft, () => latestModel.current)} corner={<TourButton sub="page-wifi" />} askCorner={<TourButton sub="page-wifi-ask" />} asking={ownScreen === "wifi-ask"} onAsk={() => setView("wifi-ask")}
          onBack={() => setView("back")} onBackFromAsk={() => setView("back")} onSaved={() => externalSaved("wifi")} />
      )}
      {ownScreen?.startsWith("ordering") && model && (
        <OrderingScreen ctx={screenCtx} ask={(ownScreen.slice("ordering-".length) || "main") as OrderingAsk} model={model} saving={profileSaving} trouble={draftTrouble()}
          writes={{ flush: () => draft.flush(), savedRevision: draft.savedRevision, adoptDraftRevision: draft.adoptDraftRevision, reload: draft.reload, carryOrderTypes: draft.carryOrderTypes, orderTypesSent: draft.orderTypesSent }}
          onAsk={(ask) => setView(`ordering-${ask}`)} onBack={() => setView("back")} onSaved={() => setSavedSection("ordering")}
          onOffers={() => setView("checkout-offers")} onOpenHours={() => openPart("opening-hours")} />
      )}
      </MayPublish.Provider>
      {ownScreen && isContactView(ownScreen) && model && (
        <ContactScreen view={ownScreen} ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null }} model={model} update={updateModel}
          onSaved={setSavedSection} onBack={() => { setAdding(false); setView("back"); }} onView={(next) => { setAdding(false); setView(next); }} publishShown={draft.unpublished}
          startAdding={adding} onFooterLogo={() => openEditor("profile-footer", null, null, model, false)}
          bar={(saved) => publishBar({ ...saved, onRetry: () => void commit(model) })} />
      )}
      {ownScreen && isLookView(ownScreen) && model && (
        <LookScreens view={ownScreen} ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null }} model={model} update={updateModel}
          choice={style} onView={setView} onSaved={setSavedSection} onProducts={onProducts} publishShown={draft.unpublished} troubled={draft.status === "error" || draft.conflict}
          onChosen={() => { setSavedSection("style"); draft.markUnpublished(); reloadPreviews(); setView("back"); }}
          bar={(saved) => publishBar({ ...saved, onRetry: () => void commit(model) })} />
      )}
      {/* Says a lesson's "Use this style" was done, on whichever screen follows. */}
      {style.chosenNow && <span className="sr-only" data-help-report="template.use" data-help-state="saved">{pick(locale, "Your style is set.", "تم تحديد شكل صفحتك.")}</span>}
      {!onPage && !ownScreen && (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {draft.loadError ? (
              <div className="flex min-h-full items-center justify-center p-4">
                <ErrorState error={{ code: "draft_load_failed", message: draft.loadError.message }} onRetry={() => void draft.reload()} />
              </div>
            ) : draft.loading ? (
              <div className="flex min-h-full items-center justify-center p-4"><LoadingState label={pick(locale, "Loading your page", "جارٍ تحميل صفحتك")} /></div>
            ) : !model ? (
              <div className="flex min-h-full items-center justify-center p-4">
                <EmptyState
                  title={pick(locale, "No editable page", "لا توجد صفحة قابلة للتحرير")}
                  description={pick(locale, "Ask an administrator to assign a page with a profile.", "اطلب من المسؤول تعيين صفحة تحتوي على ملف تعريف.")}
                />
              </div>
            ) : (
              <PageHome businessId={businessId} locale={locale} view={view} model={model} ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null }}
                samples={samples} styleWaiting={style.waiting} wifiOpen={mayUse("wifi", access)} onView={setView} onOpen={openPart} onToggleLocale={onToggleLocale} onProducts={onProducts} />
            )}
          </div>
          {model && !draft.loadError && publishBar()}
        </>
      )}
      {/* The page stays loaded behind the lists, so it opens at once and can say which parts are examples. */}
      <div className={onPage ? `flex min-h-0 flex-1 flex-col${hourShown ? " overflow-y-auto" : ""}` : "pointer-events-none invisible absolute inset-0 flex flex-col overflow-hidden"}>
      {/* Editing on the page has one line and Done; "See my page" has the way back, and the publish bar under the page. */}
      {view === "edit" ? (
        <ArrangeHeader locale={locale} panel={arrange.panel} emptyMenu={samples.has("catalog-products")} onBack={() => setView("back")} onProducts={onProducts} />
      ) : <TopBar locale={locale} onBack={() => setView("home")} />}
      <div className={`relative flex${hourShown ? "" : " min-h-0"} flex-1 justify-center md:pb-4`}>
        {view === "edit" && slowPublish && (
          <p role="status" className="absolute inset-x-3 top-2 z-10 rounded-lg bg-background/95 px-3 py-2 text-sm shadow ring-1 ring-foreground/10">{slowPublishText(locale)}</p>
        )}
        {view === "edit" && draft.publishIssue && (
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
        {view === "edit" && draft.notice && (
          <div role="status" aria-live="polite" className="absolute inset-x-3 top-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-background/95 px-3 py-2 text-sm shadow ring-1 ring-foreground/10">
            {/* Wide buttons drop to their own line instead of squeezing the words into a column. */}
            <span className="min-w-48 flex-1">{draft.notice}</span>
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
          onPage && <div className="flex flex-1 items-center justify-center p-4">
            <ErrorState error={{ code: "draft_load_failed", message: draft.loadError.message }} onRetry={() => void draft.reload()} />
          </div>
        ) : !draft.loading && !model ? (
          onPage && <div className="flex flex-1 items-center justify-center p-4">
            <EmptyState
              title={pick(locale, "No editable page", "لا توجد صفحة قابلة للتحرير")}
              description={pick(locale, "Ask an administrator to assign a page with a profile.", "اطلب من المسؤول تعيين صفحة تحتوي على ملف تعريف.")}
            />
          </div>
        ) : (
          <div className="flex min-h-0 w-full flex-1 flex-col md:w-[390px] md:flex-none">
            {mode === "customer" && seenTimes && model && (
              <Suspense fallback={null}>
                <HourSlider locale={locale} menu={seenTimes} hours={model as HoursContent} post={(command) => customerRef.current?.post(command)} />
              </Suspense>
            )}
            {mode === "customer" && (
              <SampleNote
                locale={locale}
                samples={samples}
                onAdd={(section) => openSectionFromIssue(section)}
              />
            )}
            <div
              ref={frameBoxRef}
              data-help="pages.preview"
              className={`relative ${hourShown ? "min-h-80" : "min-h-0"} flex-1 overflow-hidden bg-background md:max-h-[844px] md:rounded-[2.5rem] md:border md:shadow-xl`}
            >
              <PreviewFrame
                ref={editRef}
                src={ownerPath(businessId, pageId, `/preview?ui=${locale}&real=1`)}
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
                  onLoaded={(doc) => { setCustomerLoaded(true); setSeenTimes(previewMenu(doc)); }}
                  onMessage={() => undefined}
                />
              )}
              {view === "edit" && model && !draft.conflict && (
                <ArrangeToast locale={locale} last={arrange.last} status={draft.status} onUndo={arrange.undo} onRetry={() => void commit(model)} />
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
      {view === "see" && model && !draft.loadError && publishBar()}
      </div>
      {active && model && (
        <MorphDialog
          open={active.open}
          origin={active.origin}
          title={title}
          tour={active.section === "opening-hours" && <TourButton sub="page-hours" />}
          locale={locale}
          onRequestClose={leave.request}
          onClosed={() => {
            setDialog(null);
            if (ringAfterClose.current) { ringAfterClose.current = false; setRingPublish(true); }
            else editFrame()?.focus();
          }}
        >
          {isExternalSection(active.section) ? (
            <div className="contents" onInput={leave.typed}>
            <ExternalEditor
              section={active.section}
              ctx={{ businessId, pageId, locale, currency: pageCurrency(model), presetId: draft.draft?.businessTypePresetId ?? null, ...(draft.draft?.timezone ? { timeZone: draft.draft.timezone } : {}), ...(model.orderDeals ? { orderDeals: model.orderDeals as NonNullable<EditorContext["orderDeals"]> } : {}), ...(active.offerStart ? { offerStart: active.offerStart } : {}) }}
              item={active.item}
              context={active.context}
              // A save that answers after its window was closed must not close the one open now.
              onSaved={() => { leave.stored(); externalSaved(active.section); if (shownRef.current?.visit === active.visit) closeDialog(); reloadPreviews(); }}
              onChanged={() => { leave.stored(); externalSaved(active.section); reloadPreviews(); }}
              // The pressed page has no Publish button: the first screen has it.
              onShowPublish={canPublish ? () => { ringAfterClose.current = true; closeDialog(); if (view === "edit") setView("back"); } : undefined}
              onCancel={closeDialog}
              onLeftCard={leave.stored}
            />
            </div>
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
                  onChange={(working) => setDialog((current) => (current ? { ...current, working, ...(contactWindow ? { validationVisible: true } : {}) } : current))}
                  onPickedDays={(days) => setDialog((current) => (current ? { ...current, days } : current))}
                  onFieldTouched={() => setDialog({ ...active, validationVisible: true })}
                  {...(active.special ? { startSpecial: true } : {})}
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
              failure={failed?.visit === active.visit && draft.status !== "saved" ? {
                message: failed.message,
                // Saved elsewhere meanwhile: Done alone cannot get past it, the owner says which version stays.
                ...(draft.conflict ? { choices: [
                  { label: pick(locale, "Keep my change", "احتفظ بتعديلي"), onPress: () => finishDone(draft.keepMine) },
                  { label: pick(locale, "Use the other version", "استخدم النسخة الأخرى"), onPress: () => { draft.takeLatest(); closeDialog(); } },
                ] } : {}),
              } : null}
              canDelete={active.index !== null && !active.isNew}
              onCancel={closeDialog}
              onDone={() => (active.section === "opening-hours" && active.working === model ? (closeDialog(), Promise.resolve(true)) : finishDone())}
              onDelete={deleteCard}
              {...(active.section === "opening-hours" ? { only: active.days ? saveDaysLabel(active.days, locale) : active.working === model ? pick(locale, "Done", "تم") : pick(locale, "Save", "حفظ") } : {})}
            />
          )}
          </>
          )}
        </MorphDialog>
      )}
      {leave.question}
      {timesNotice.sheet}
      <DoneReport />
    </div>
  );
}
