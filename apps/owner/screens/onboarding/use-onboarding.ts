// Owns the wizard's state: progress (step, field statuses, skipped steps) and the profile-view draft (through the live editor's useProfileDraft) saved as the owner goes, the page's template,
// the AI's suggestions, the catalog, whether the plan has a cart and the page address. Saving is low-cost: only what changed, on a step change, a hidden tab or a closing page (never on a timer;
// the browser keeps a local copy in between, local-copy.ts), and the saves and the opening reads that leave together share one Worker request (apps/owner/api-batch.ts).
// What a reload must bring back is saved with the progress (`resume.ts`: the style being looked at, the page step's open and skipped screens, the fields found in photos, the hours hint, the photos' names and statuses) and the owner's typed name with its own save.
// Excludes the screens (steps/*.tsx), the AI reading of photos (use-photo-intake.ts) and publishing rules (live-editor/publish.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chooseOwnerTemplate, ownerBusinessRequest, ownerGet, type OwnerBusinessBrand, type OwnerProfilePalettes } from "@/apps/owner/api";
import { bindFlushOnLeave, createAutosaver, SAVE_ON_STEP_CHANGE, stableJson } from "@/apps/owner/autosave";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { useProfileDraft } from "@/apps/owner/screens/live-editor/use-profile-draft";
import { asError } from "@/apps/owner/ui";
import { getProgress, loadCartAccess, loadOrderModes, loadPersonName, loadWifiEntitled, savePersonName, type MenuReading, type OrderMode } from "./api";
import { pickAboutOption, withAboutOption } from "./about";
import { hasHours } from "./hours-week";
import { completeScreen, nextScreen, previousScreen, screenToOpen, skipScreen } from "./page-screens";
import { createProgressSaver, snapshotOf } from "./progress-save";
import { createLocalCopyWriter, readLocalCopy, usableLocalCopy } from "./local-copy";
import { buildResume } from "./resume";
import {
  allRedKeys, clearRedFields, holdsOwnText, missingWithoutReds, PAGE_FIELDS, QUICK_FIELDS, redKeys, statusAfterEdit, statusOf, withStatus, writeField, withBilingualPage,
  applyReading,
} from "./fields";
import type { IntakeResult } from "./use-photo-intake";
import { emptyStatuses, GROUPS, openingStep, STEPS, withoutSkipped, withSkipped, type BrandSuggestion, type FieldStatuses, type GroupId, type Locale, type PageScreen, type Progress, type ResumePhotos, type Step, type StepperStep, type TextFieldKey } from "./types";

/** What the wizard needs of the saved catalog: its sections and each item's name, section and photo. */
export type CatalogLite = {
  categories?: Array<{ id: string; title: { ar?: string; en?: string }; imageAssetId?: string | null; imageContentType?: "image/avif" | "image/webp" | null }>;
  products: Array<{ id?: string; title?: { ar?: string; en?: string }; categoryIds?: string[]; imageAssetId?: string | null; /** Read for an item's flavour labels (the one-tap check). */ options?: Array<{ id: string; values: unknown[] }> }>;
};

/** The steps this owner passes through, in order: the catalog part only with a catalog, the cart only with ordering (and a catalog to order from). */
export function visibleSteps(catalogAvailable: boolean, cartAvailable: boolean): Step[] {
  const catalogOnly: Step[] = ["menu", "media", "catalog_check", "options", "offers"];
  return STEPS.filter((step) => (!catalogOnly.includes(step) || catalogAvailable) && (step !== "cart" || (cartAvailable && catalogAvailable)));
}
/** The steps the top bar counts, in order: the grouped ones this owner passes through. */
export const stepperSteps = (steps: readonly Step[]): StepperStep[] => GROUPS.flatMap((group) => group.steps.filter((step) => steps.includes(step)));
/** The stepper's groups that still have steps, each with the steps this owner passes through. */
export const stepGroups = (steps: readonly Step[]): Array<{ id: GroupId; steps: Step[] }> =>
  GROUPS.map((group) => ({ id: group.id, steps: group.steps.filter((step) => steps.includes(step)) })).filter((group) => group.steps.length > 0);

export function useOnboarding({ businessId, pageId, locale }: { businessId: string; pageId: string; locale: Locale }) {
  const draft = useProfileDraft({ businessId, pageId, locale, autosaveMs: SAVE_ON_STEP_CHANGE });
  const [progress, setProgress] = useState<Progress | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [rawStep, setStepState] = useState<Step>("welcome");
  const [fields, setFields] = useState<FieldStatuses>(emptyStatuses);
  const [skipped, setSkipped] = useState<string[]>([]);
  // The open screen of the `page` step and the ones skipped on it (page-screens.ts).
  const [screen, setScreen] = useState<PageScreen>("name");
  const [unfinished, setUnfinished] = useState<PageScreen[]>([]);
  const [aiFilled, setAiFilled] = useState<ReadonlySet<TextFieldKey>>(new Set());
  const [personName, setPersonNameState] = useState("");
  const [photos, setPhotos] = useState<ResumePhotos>({});
  const [brand, setBrand] = useState<OwnerBusinessBrand | null>(null);
  const [suggestion, setSuggestion] = useState<BrandSuggestion | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogLite | null>(null);
  const [catalogChecked, setCatalogChecked] = useState(false);
  const [cartAccess, setCartAccess] = useState(false);
  const [wifiEntitled, setWifiEntitled] = useState(false);
  const [hoursHint, setHoursHint] = useState("");
  const [orderModes, setOrderModes] = useState<OrderMode[]>(["onsite", "delivery", "pickup"]);
  const [menuReading, setMenuReading] = useState<MenuReading | null>(null);
  const [pageUrl, setPageUrl] = useState<string | null>(null);
  const [readingFailed, setReadingFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Progress auto-save: sends only what changed since the last save (a partial PUT), see progress-save.ts. A 409 reloads the progress from the server (applyProgress) and keeps the server's values.
  const applyProgressRef = useRef<(saved: Progress) => void>(() => undefined);
  // The progress as the server holds it (stable JSON): the local copy records it, so a newer server progress wins over an older copy on the next load.
  const serverProgress = useRef("");
  const progressSaver = useMemo(() => createProgressSaver({ businessId, pageId, delayMs: SAVE_ON_STEP_CHANGE, onReload: (latest) => applyProgressRef.current(latest), onSaved: (saved) => { serverProgress.current = stableJson(saved); } }), [businessId, pageId]);
  // The owner's typed name is saved as they type it (a moment after the last key, only when it changed and is a name the Worker takes), not only when Continue is pressed.
  const nameSaver = useMemo(() => createAutosaver<string>({
    delayMs: SAVE_ON_STEP_CHANGE,
    save: async (name, _saved, { keepalive }) => {
      const trimmed = name.trim();
      if (!trimmed) return true; // a name cannot be cleared on the Worker: nothing to send
      try { await savePersonName(trimmed, { keepalive }); return true; } catch { return false; } // a name the Worker refuses stays unsaved; the next change or Continue tries again
    },
  }), []);
  const setPersonName = useCallback((name: string) => { setPersonNameState(name); nameSaver.change(name); }, [nameSaver]);
  // Edits from several places (typing, two photo uploads finishing together) each start from the latest model, never an older render's.
  const liveModel = useRef<ProfileModel | null>(null);
  liveModel.current = draft.model;
  const commit = draft.commit;
  const update = useCallback((change: (model: ProfileModel) => ProfileModel) => {
    const base = liveModel.current;
    if (!base) return;
    const next = change(base);
    liveModel.current = next;
    void commit(next);
  }, [commit]);

  useEffect(() => {
    let current = true;
    setLoadError(null);
    Promise.all([
      getProgress(businessId, pageId),
      loadPersonName().catch(() => ""),
      ownerBusinessRequest<OwnerProfilePalettes>(businessId, "/profile-palettes").then((value) => value.brand).catch(() => null),
      ownerGet<CatalogLite>(businessId, pageId, "/catalog").catch(() => null),
      ownerGet<{ page?: { url?: string | null } }>(businessId, pageId, "/share").then((value) => value.page?.url ?? null).catch(() => null),
      loadCartAccess(businessId),
      loadOrderModes(businessId, pageId),
      loadWifiEntitled(businessId, pageId),
    ]).then(([saved, name, palette, products, url, cart, modes, wifi]) => {
      if (!current) return;
      progressSaver.reset(snapshotOf(saved));
      serverProgress.current = stableJson(snapshotOf(saved));
      nameSaver.reset(name);
      setProgress(saved); setStepState(openingStep(saved)); setFields(saved.fields); setSkipped(saved.skipped);
      // the view the owner left: the style they were looking at, the fields found in photos, the hours hint and the photos' statuses
      setPicked(saved.resume.template ?? null); setAiFilled(new Set(saved.resume.found ?? [])); setHoursHint(saved.resume.hoursHint ?? ""); setPhotos(saved.resume.photos ?? {});
      setScreen(saved.resume.screen ?? "name"); setUnfinished(saved.resume.unfinished ?? []);
      setPersonNameState(name); setBrand(palette); setCatalog(products); setCatalogChecked(true); setPageUrl(url); setCartAccess(cart); setOrderModes(modes); setWifiEntitled(wifi);
    }).catch((failure) => { if (current) setLoadError(asError(failure)); });
    return () => { current = false; };
  }, [businessId, pageId, attempt, progressSaver, nameSaver]);

  // The browser's copy (local-copy.ts): brought back once on load when it was made from what the server still holds; kept a moment after each pause.
  const store = typeof localStorage === "undefined" ? null : localStorage;
  const localWriter = useMemo(() => createLocalCopyWriter<ProfileModel, ReturnType<typeof snapshotOf>>(store, businessId, pageId), [store, businessId, pageId]);
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !draft.model || !progress) return;
    restored.current = true;
    const copy = usableLocalCopy(readLocalCopy<ProfileModel, ReturnType<typeof snapshotOf>>(store, businessId, pageId),
      { revision: draft.savedRevision(), model: draft.model, progress: snapshotOf(progress), name: personName });
    if (!copy) return;
    liveModel.current = copy.model;
    void commit(copy.model);
    setStepState(copy.progress.step); setFields(copy.progress.fields); setSkipped(copy.progress.skipped);
    setPicked(copy.progress.resume.template ?? null); setAiFilled(new Set(copy.progress.resume.found ?? [])); setHoursHint(copy.progress.resume.hoursHint ?? ""); setPhotos(copy.progress.resume.photos ?? {});
    setScreen(copy.progress.resume.screen ?? "name"); setUnfinished(copy.progress.resume.unfinished ?? []);
    if (copy.name) { setPersonNameState(copy.name); nameSaver.change(copy.name); }
  }, [draft, progress, personName, store, businessId, pageId, commit, nameSaver]);

  // Fields that already hold text in the draft (an existing page) start as the owner's own, not blank.
  const reconciled = useRef(false);
  useEffect(() => {
    if (reconciled.current || !draft.model || !progress) return;
    reconciled.current = true;
    const model = draft.model;
    setFields((current) => [...PAGE_FIELDS, ...QUICK_FIELDS].reduce((next, key) => (statusOf(next, key) === "empty" && holdsOwnText(model, key) ? withStatus(next, key, "ok") : next), current));
  }, [draft.model, progress]);

  const steps = useMemo(() => visibleSteps(catalog !== null || !catalogChecked, cartAccess), [catalog, catalogChecked, cartAccess]);
  // A saved step this plan has no part for (the cart without ordering) opens at the page step.
  const step: Step = steps.includes(rawStep) ? rawStep : "page";

  // Progress is saved 2 s after the last change, as a partial save of what changed; a failed save is retried by the next change.
  applyProgressRef.current = (latest) => {
    progressSaver.reset(snapshotOf(latest));
    setProgress(latest); setStepState(openingStep(latest)); setFields(latest.fields); setSkipped(latest.skipped);
    setScreen(latest.resume.screen ?? "name"); setUnfinished(latest.resume.unfinished ?? []);
  };
  const resume = useMemo(() => buildResume({ picked, found: aiFilled, hoursHint, photos, screen: step === "page" ? screen : "name", unfinished }), [picked, aiFilled, hoursHint, photos, step, screen, unfinished]);
  useEffect(() => { progressSaver.change({ step, fields, skipped, resume }); }, [progressSaver, step, fields, skipped, resume]);
  // The local copy follows every change (written once the owner pauses), from the revision and progress the server holds now.
  const draftModel = draft.model;
  const savedRevision = draft.savedRevision;
  useEffect(() => {
    if (!draftModel || !progress || !restored.current) return;
    localWriter.change({ baseRevision: savedRevision(), baseProgress: serverProgress.current, model: draftModel, progress: { step, fields, skipped, resume }, name: personName });
  }, [localWriter, draftModel, progress, savedRevision, step, fields, skipped, resume, personName]);
  // A step change saves what is waiting (progress and the draft) at once; a hidden tab, a closing page and leaving the wizard do too, as keepalive requests.
  const flushDraft = useRef(draft.flush);
  flushDraft.current = draft.flush;
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    const from = shownStep.current;
    shownStep.current = step;
    // Within one part (Home page, Catalog) a step change saves nothing: the local copy holds it, and the part's preview saves before it loads.
    // Leaving a part, publishing and finishing save at once.
    if (!savesOnStepChange(from, step)) return;
    void progressSaver.flush();
    void nameSaver.flush();
    void flushDraft.current();
  }, [progressSaver, nameSaver, step]);
  useEffect(() => bindFlushOnLeave({ document, window }, () => { localWriter.flush(); void progressSaver.flush(true); void nameSaver.flush(true); void flushDraft.current({ keepalive: true }); }), [progressSaver, nameSaver, localWriter]);

  const suggested = useMemo(() => (suggestion ? templateIdsOf(suggestion) : []), [suggestion]);
  const templateChosen = Boolean(progress?.templateChosen || brand?.ownerTemplateChosenAt);
  const chosenTemplate = templateChosen ? brand?.siteTemplateId ?? null : null;
  const activeTemplate = chosenTemplate ?? picked ?? suggested[0] ?? null;

  /** A jump to a step. A jump to the page step from elsewhere opens the screen that needs work. */
  const go = useCallback((target: Step) => {
    setError("");
    if (target === "page" && step !== "page" && draft.model) setScreen(screenToOpen({ model: draft.model, fields, unfinished, templateChosen }));
    setStepState(target);
  }, [step, draft.model, fields, unfinished, templateChosen]);
  /** One screen forward, from Continue or Skip: inside the page step its next screen, else the next step. */
  const forward = useCallback(() => {
    const following = step === "page" ? nextScreen(screen) : null;
    setError("");
    if (following) { setScreen(following); return; }
    const target = steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)] ?? "done";
    if (target === "page") setScreen("name");
    setStepState(target);
  }, [step, screen, steps]);
  const next = useCallback(() => {
    if (step === "page") {
      const done = completeScreen(unfinished, screen);
      setUnfinished(done.unfinished);
      if (done.pageDone) setSkipped((current) => withoutSkipped(current, step));
    } else setSkipped((current) => withoutSkipped(current, step));
    forward();
  }, [step, screen, unfinished, forward]);
  const skip = useCallback(() => {
    if (step === "page") setUnfinished((current) => skipScreen(current, screen));
    setSkipped((current) => withSkipped(current, step));
    forward();
  }, [step, screen, forward]);
  const back = useCallback(() => {
    setError("");
    const earlier = step === "page" ? previousScreen(screen) : null;
    if (earlier) { setScreen(earlier); return; }
    const index = steps.indexOf(step);
    if (index <= 0) return;
    if (steps[index - 1] === "page") setScreen("style");
    setStepState(steps[index - 1]!);
  }, [step, screen, steps]);

  const editField = useCallback((key: TextFieldKey, value: string) => {
    update((model) => writeField(model, key, value));
    setFields((current) => withStatus(current, key, statusAfterEdit(statusOf(current, key), value)));
    setAiFilled((current) => { const nextSet = new Set(current); nextSet.delete(key); return nextSet; });
  }, [update]);
  const confirmField = useCallback((key: TextFieldKey) => setFields((current) => withStatus(current, key, "ok")), []);

  const saveName = useCallback(async (name: string) => {
    setPersonNameState(name);
    nameSaver.change(name);
    await nameSaver.flush();
  }, [nameSaver]);

  const applyIntake = useCallback(({ reading, suggestion }: IntakeResult) => {
    if (!reading && !suggestion) setReadingFailed(true);
    if (suggestion) setSuggestion(suggestion);
    const base = liveModel.current;
    if (!base) return;
    const outcome = reading ? applyReading(base, fields, reading) : { model: base, fields, hoursHint: "" };
    // the brand route's About (in the voice it decided on) fills the About section while the owner has written none; the wizard's page is Arabic first, so a fresh page takes the
    // bilingual shape before it, and an About written in another language than the page's is not put on it
    const option = suggestion ? pickAboutOption(suggestion.aboutOptions, suggestion.tone) : null;
    const prepared = option && !outcome.model.businessName.trim() ? withBilingualPage(outcome.model) : outcome.model;
    const language = suggestion?.languageChoice?.primary;
    const model = withAboutOption(prepared, option && (!language || language === prepared.language) ? option : null);
    if (model !== base) update(() => model);
    if (!reading) return;
    setFields(outcome.fields);
    setHoursHint(outcome.hoursHint);
    setAiFilled(new Set([...PAGE_FIELDS, ...QUICK_FIELDS].filter((key) => statusOf(fields, key) === "empty" && statusOf(outcome.fields, key) !== "empty")));
  }, [update, fields]);

  /** An edit of the opening hours: the status follows what the page then holds (none: empty; the owner's first hours: ok; a red week stays red until Confirm). */
  const editHours = useCallback((change: (model: ProfileModel) => ProfileModel) => {
    const base = liveModel.current;
    if (!base) return;
    const next = change(base);
    update(() => next);
    setFields((current) => withStatus(current, "hours", statusAfterEdit(statusOf(current, "hours"), hasHours(next) ? "set" : "")));
    setAiFilled((current) => { const nextSet = new Set(current); nextSet.delete("hours"); return nextSet; });
    if (hasHours(next)) setHoursHint("");
  }, [update]);

  /** The one-time template choice; resolves to true when the server took it. */
  const confirmTemplate = useCallback(async (id: string): Promise<boolean> => {
    if (!brand) return false;
    setPicked(id);
    setBusy(true); setError("");
    try {
      const saved = await chooseOwnerTemplate(businessId, id, brand.revision);
      setBrand({ ...brand, ...saved, siteTemplateId: saved.siteTemplateId ?? id, ownerTemplateChosenAt: saved.ownerTemplateChosenAt ?? new Date().toISOString() });
      setProgress((current) => (current ? { ...current, templateChosen: true } : current));
      return true;
    } catch (failure) {
      setError(asError(failure).message);
      return false;
    } finally { setBusy(false); }
  }, [brand, businessId]);

  /** Publishes from the last step. `withoutRed` first empties every field still marked unsure. */
  const publish = useCallback(async (withoutRed: boolean): Promise<boolean> => {
    if (!draft.model) return false;
    setBusy(true); setError("");
    try {
      if (withoutRed) {
        // a value the owner has not confirmed is never published, and a page the Worker would refuse without it is not cleared first
        if (missingWithoutReds(draft.model, fields).length) return false;
        const cleared = clearRedFields(draft.model, fields);
        setFields(cleared.fields);
        await draft.commit(cleared.model);
      }
      const done = await draft.publish();
      if (done) { setSkipped((current) => withoutSkipped(current, "publish")); go("done"); }
      return done;
    } finally { setBusy(false); }
  }, [draft, fields, go]);

  /** Marks the wizard finished (step done) and saves that before the screen leaves. */
  const finish = useCallback(async () => { progressSaver.change({ step: "done", fields, skipped, resume }); await progressSaver.flush(); }, [progressSaver, fields, skipped, resume]);

  const refreshCatalog = useCallback(() => { void ownerGet<CatalogLite>(businessId, pageId, "/catalog").then(setCatalog, () => undefined); }, [businessId, pageId]);

  const model = draft.model;
  return {
    loading: (!progress && !loadError) || draft.loading, loadError: loadError ?? draft.loadError, retry: () => { setAttempt((value) => value + 1); void draft.reload(); },
    progress, step, screen, steps, fields, skipped, aiFilled, personName, setPersonName, model, draft, brand, suggestion, suggested, picked, setPicked, templateChosen, chosenTemplate, activeTemplate,
    catalog, refreshCatalog, cartAccess, orderModes, menuReading, setMenuReading, pageUrl, readingFailed, busy, error, reds: allRedKeys(fields), pageReds: redKeys(fields, PAGE_FIELDS), quickReds: redKeys(fields, QUICK_FIELDS),
    wifiEntitled, hoursHint, setPhotos, photos, flush: draft.flush, go, next, skip, back, update, editField, editHours, confirmField, saveName, applyIntake, confirmTemplate, publish, finish,
  };
}

/** Whether moving from one step to another saves at once: when it leaves a part of the top bar (or welcome), and on publish and done.
 *  Within a part the browser's local copy holds the edits, and the part's preview saves before it loads (use-preview-nonce.ts). */
export function savesOnStepChange(from: Step, to: Step): boolean {
  if (to === "publish" || to === "done") return true;
  const partOf = (step: Step) => GROUPS.find((group) => (group.steps as readonly Step[]).includes(step))?.id ?? step;
  return partOf(from) !== partOf(to);
}

/** The suggestions in the order to show them: the colour-closest first, at most three. */
export function templateIdsOf(suggestion: BrandSuggestion): string[] {
  const ids = [...new Set([...(suggestion.templateChoice?.closest ? [suggestion.templateChoice.closest] : []), ...suggestion.templateIds])];
  return ids.slice(0, 3);
}
export type Onboarding = ReturnType<typeof useOnboarding>;
