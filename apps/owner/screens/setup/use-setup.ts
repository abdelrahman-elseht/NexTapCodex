// Owns the new setup's state: the position, the field statuses and the page draft, saved so the owner can leave and come
// back. The draft is the live editor's own (useProfileDraft) and the saving is today's setup's (progress-save.ts and
// local-copy.ts): to the Worker when a part ends, when the page is hidden or left and when it is finished, never on a
// timer, with a copy in the browser in between. The position travels in the progress's `resume.setup`, so no new request
// and no new column. Excludes the screens and the walking rules (flow.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bindFlushOnLeave, SAVE_ON_STEP_CHANGE, stableJson } from "@/apps/owner/autosave";
import { readPlanFeatures, type PlanFeatureState } from "@/apps/owner/plan-features";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { useProfileDraft } from "@/apps/owner/screens/live-editor/use-profile-draft";
import { asError } from "@/apps/owner/ui";
import { getProgress } from "../onboarding/api";
import { holdsOwnText, PAGE_FIELDS, QUICK_FIELDS, statusOf, withStatus } from "../onboarding/fields";
import { createLocalCopyWriter, readLocalCopy, usableLocalCopy } from "../onboarding/local-copy";
import { createProgressSaver, snapshotOf } from "../onboarding/progress-save";
import type { SetupTimes } from "@/workers/phase1-foundation/src/domain/setup-screens";
import { emptyStatuses, type FieldStatuses, type Locale, type Progress, type TextFieldKey } from "../onboarding/types";
import { positionFromOld } from "./from-old";
import { advance, isCheckpoint, markPassed, moveTo, openAt, partOf, previousScreen, rebased, skip as skipped, START, type SetupPart, type SetupPlan, type SetupPosition, type SetupScreen } from "./flow";

export function planOf(features: PlanFeatureState["features"]): SetupPlan {
  const has = (feature: keyof PlanFeatureState["features"]) => features[feature] !== false;
  return { catalog: has("catalog"), cart: has("cart"), offers: has("offers"), loyalty: has("loyalty"), ringing: has("cashierRing"), staffExtras: has("staffExtras"), waiterScan: has("waiterScan"),
    menuTimes: has("catalog") && has("menuTimes") && has("menuTimesEdit") };
}

/** The browser's copy is written this soon after the last change. A tab or browser that dies before it (no leave event) loses
 *  only what was typed in this short moment; today's setup waits longer. No request is made by it. */
const COPY_DELAY_MS = 300;

type Snapshot = ReturnType<typeof snapshotOf>;
/** What is saved: the stored progress with this setup's position and field statuses. The old `step` is left alone until the end. */
export const setupSnapshot = (saved: Progress, position: SetupPosition, fields: FieldStatuses, done: boolean): Snapshot => {
  const base = snapshotOf(saved);
  return { ...base, step: done ? "done" : base.step, fields, resume: { ...base.resume, setup: position } };
};

type Loaded = { progress: Progress; plan: SetupPlan };

export function useSetupState({ businessId, pageId, locale }: { businessId: string; pageId: string; locale: Locale }) {
  const draft = useProfileDraft({ businessId, pageId, locale, autosaveMs: SAVE_ON_STEP_CHANGE });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [position, setPosition] = useState<SetupPosition>(START);
  const [fields, setFields] = useState<FieldStatuses>(emptyStatuses);
  const [done, setDone] = useState(false);
  /** Finished before this visit (not by it): the setup is not shown again. */
  const [finishedBefore, setFinishedBefore] = useState(false);
  const plan = loaded?.plan ?? null;

  // What the server holds, and the save of what changed since. The Worker refuses a save when anything else saved in between
  // (another tab or phone, or today's setup): this page then takes the stored position and marks and the newest page, and says so.
  const serverProgress = useRef("");
  const seen = useRef<{ updatedAt: string | null }>({ updatedAt: null });
  const adopt = useRef<(latest: Progress) => void>(() => undefined);
  const refusals = useRef(0);
  /** The screen a refused save left this page on, while it is still open; and how often the screen must be drawn afresh. */
  const [elsewhere, setElsewhere] = useState<SetupScreen | null>(null);
  const [reloads, setReloads] = useState(0);
  const here = useRef(position);
  here.current = position;
  const saver = useMemo(() => createProgressSaver({ businessId, pageId, delayMs: SAVE_ON_STEP_CHANGE, seen: seen.current, onReload: (latest) => adopt.current(latest), onSaved: (saved) => { serverProgress.current = stableJson(saved); } }), [businessId, pageId]);
  adopt.current = (latest) => {
    saver.reset(snapshotOf(latest));
    seen.current.updatedAt = latest.updatedAt ?? null;
    serverProgress.current = stableJson(snapshotOf(latest));
    setLoaded((current) => current && { ...current, progress: latest });
    setFields(latest.fields);
    setDone(latest.completedAt !== null);
    refusals.current += 1;
    const stored = latest.resume.setup;
    const next = plan && stored ? openAt(rebased(here.current, stored), plan) : here.current;
    setPosition(next);
    setElsewhere(next.at);
    // The page may be old too, and a mark is only good for the numbers it was read from: the screen starts again from the newest.
    void draft.flush().then(draft.refresh).then(() => setReloads((count) => count + 1), () => undefined);
  };
  useEffect(() => { setElsewhere((shown) => (shown === position.at ? shown : null)); }, [position.at]);

  useEffect(() => {
    let current = true;
    setLoadError(null);
    Promise.all([getProgress(businessId, pageId), readPlanFeatures(businessId)]).then(([progress, features]) => {
      if (!current) return;
      // Without the plan the steps would be a guess, so this is a failed load like the other.
      if (!features) throw new Error(locale === "ar" ? "تعذّر قراءة خطتك. حاول مرة أخرى." : "Your plan could not be read. Try again.");
      saver.reset(snapshotOf(progress));
      seen.current.updatedAt = progress.updatedAt ?? null;
      serverProgress.current = stableJson(snapshotOf(progress));
      const plan = planOf(features.features);
      setLoaded({ progress, plan });
      // someone part way through the setup used before this one carries on from its step
      setPosition(openAt(progress.resume.setup ?? positionFromOld(progress), plan));
      setFields(progress.fields);
      setDone(progress.completedAt !== null);
      setFinishedBefore(progress.completedAt !== null);
    }).catch((failure) => { if (current) setLoadError(asError(failure)); });
    return () => { current = false; };
    // the language only words the error
  }, [businessId, pageId, attempt, saver]);

  // Edits from several places each start from the latest model, never an older render's.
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

  // Text the page already holds is the owner's own.
  const reconciled = useRef(false);
  useEffect(() => {
    if (reconciled.current || !draft.model || !loaded) return;
    reconciled.current = true;
    const model = draft.model;
    setFields((current) => [...PAGE_FIELDS, ...QUICK_FIELDS].reduce((next, key) => (statusOf(next, key) === "empty" && holdsOwnText(model, key) ? withStatus(next, key, "ok") : next), current));
  }, [draft.model, loaded]);

  const snapshot = useMemo(() => (loaded ? setupSnapshot(loaded.progress, position, fields, done) : null), [loaded, position, fields, done]);
  useEffect(() => { if (snapshot) saver.change(snapshot); }, [saver, snapshot]);

  // The browser's copy of what is not saved yet, under its own name so today's setup never reads it.
  const store = typeof localStorage === "undefined" ? null : localStorage;
  const copies = useMemo(() => createLocalCopyWriter<ProfileModel, Snapshot>(store, businessId, `${pageId}.new`, COPY_DELAY_MS), [store, businessId, pageId]);
  const restored = useRef(false);
  const savedRevision = draft.savedRevision;
  useEffect(() => {
    if (restored.current || !draft.model || !loaded) return;
    restored.current = true;
    const server = { revision: savedRevision(), model: draft.model, progress: snapshotOf(loaded.progress), name: "" };
    const own = usableLocalCopy(readLocalCopy<ProfileModel, Snapshot>(store, businessId, `${pageId}.new`), server);
    // the setup used before this one may have left edits in the browser that never reached the server
    const copy = own ?? (loaded.progress.resume.setup ? null : usableLocalCopy(readLocalCopy<ProfileModel, Snapshot>(store, businessId, pageId), server));
    if (!copy) return;
    liveModel.current = copy.model;
    void commit(copy.model);
    if (own) setPosition(openAt(copy.progress.resume.setup, loaded.plan));
    setFields(copy.progress.fields);
  }, [draft.model, loaded, store, businessId, pageId, savedRevision, commit]);
  useEffect(() => {
    if (!draft.model || !snapshot || !restored.current) return;
    copies.change({ baseRevision: savedRevision(), baseProgress: serverProgress.current, model: draft.model, progress: snapshot, name: "" });
  }, [copies, draft.model, snapshot, savedRevision]);

  const flushDraft = useRef(draft.flush);
  flushDraft.current = draft.flush;
  /** Saves what is waiting now; false when it was refused because another page had saved first. */
  const save = useCallback(async () => {
    const before = refusals.current;
    await Promise.all([saver.flush(), flushDraft.current()]);
    return refusals.current === before;
  }, [saver]);
  // A new part, a checkpoint and the end save at once; within a part the browser's copy holds the edits.
  const mark = loaded ? `${partOf(position.at)}/${isCheckpoint(position.at)}/${position.passed.length}/${done}` : "";
  const lastMark = useRef("");
  useEffect(() => {
    if (!mark) return;
    const before = lastMark.current;
    lastMark.current = mark;
    if (before && before !== mark) void save();
  }, [mark, save]);
  useEffect(() => bindFlushOnLeave({ document, window }, () => { copies.flush(); void saver.flush(true); void flushDraft.current({ keepalive: true }); }), [saver, copies]);

  /** Moves on from `from`; a screen that already went somewhere itself is left where it went. */
  const next = useCallback((from: SetupScreen) => { if (plan) setPosition((current) => (current.at === from ? advance(current, plan) : current)); }, [plan]);
  const skip = useCallback(() => { if (plan) setPosition((current) => skipped(current, plan)); }, [plan]);
  const back = useCallback(() => { if (plan) setPosition((current) => { const earlier = previousScreen(current.at, plan); return earlier ? moveTo(current, earlier) : current; }); }, [plan]);
  const go = useCallback((screen: SetupScreen) => setPosition((current) => moveTo(current, screen)), []);
  const pass = useCallback((part: SetupPart) => setPosition((current) => markPassed(current, part)), []);
  /** Saved with the position, so it goes and comes back the same way. */
  const keepTimes = useCallback((times: SetupTimes) => setPosition((current) => ({ ...current, times })), []);
  /** The setup is over: today's setup then never opens by itself and Home stops offering this one. */
  const finish = useCallback(() => setDone(true), []);
  const confirm = useCallback((keys: readonly TextFieldKey[]) => setFields((current) => keys.reduce((list, key) => (statusOf(list, key) === "unsure" ? withStatus(list, key, "ok") : list), current)), []);

  const ctx: EditorContext = useMemo(() => ({ businessId, pageId, locale }), [businessId, pageId, locale]);
  return {
    loading: (!loaded && !loadError) || draft.loading,
    loadError: loadError ?? draft.loadError,
    retry: () => { setAttempt((value) => value + 1); void draft.reload(); },
    businessId, pageId, locale, ctx, plan, position, done, finishedBefore,
    /** Whether the reader of photos can run for this business (plan and configuration). */
    aiAvailable: loaded?.progress.aiAvailable ?? false,
    published: loaded?.progress.published ?? false,
    model: draft.model, draft, update, fields, setFields, confirm,
    elsewhere: elsewhere === position.at, reloads,
    next, skip, back, go, pass, keepTimes, finish, save,
  };
}

export type SetupState = Omit<ReturnType<typeof useSetupState>, "plan" | "model"> & { plan: SetupPlan; model: ProfileModel };
