// Owns loading, queued saving, and revision fencing of the profile-view draft for the live editor and the setup wizard.
// The live editor saves every edit at once, one at a time; one made as the page is closed or hidden does not wait its turn (saves-on-way.ts). With `autosaveMs` (the wizard) edits are saved that long after the last change, only when the draft differs from what was last saved,
// and at once on `flush` (a step change, a hidden tab or a closing page, the last two with keepalive); a 409 then reloads the draft from the server instead of overwriting it.
// The live editor also keeps a change on the phone until the server takes it (apps/owner/unsent-page.ts): sent again when the connection is back, on "Try again", or after a reload.
// Excludes rendering, preview frame control, and editor state; saves go through the owner API only.
import { useCallback, useEffect, useRef, useState } from "react";
import { OwnerAccessError, OwnerConflictError, ownerGet, ownerPut } from "@/apps/owner/api";
import { createAutosaver, keepaliveFits, stableJson, type Autosaver } from "@/apps/owner/autosave";
import { publishUnconfirmed } from "@/apps/owner/publish-feedback";
import { againstServer, dropUnsent, isOnWay, keepUnsent, noteOnWay, readUnsent, type Unsent } from "@/apps/owner/unsent-page";
import { contentPrint } from "@/workers/phase1-foundation/src/domain/content-print";
import { useSignedInAgain } from "@/apps/owner/session";
import { asError } from "@/apps/owner/ui";
import type { Draft } from "@/apps/owner/types";
import { pick, type Locale } from "./copy";
import { mergeDraft } from "./merge-draft";
import { orderTypesOnWay, type CarriedOrderTypes } from "./order-types-on-way";
import type { ProfileModel } from "./profile-model";
import { removeFreshUploads, unusedFreshUploads } from "./fresh-uploads";
import { usePageClosing } from "./page-closing";
import { createSavesOnWay } from "./saves-on-way";
import { normalizeProfileModel } from "./profile-normalize";
import { publishEverything, publishIssueFrom, type PublishIssue } from "./publish";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

type Options = { businessId: string; pageId: string; locale: Locale; onDraftChanged?: () => void; /** Auto-save mode: the delay after the last change, or null to save only on flush. */ autosaveMs?: number | null };

export function useProfileDraft({ businessId, pageId, locale, onDraftChanged, autosaveMs }: Options) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [model, setModel] = useState<ProfileModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [notice, setNotice] = useState("");
  // Where the page opens for customers after the last successful publish; null before that or when unknown.
  const [liveUrl, setLiveUrl] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishIssue, setPublishIssue] = useState<PublishIssue | null>(null);
  // What the Publish button last did, for the lessons; an edit puts it back to idle.
  const [publishState, setPublishState] = useState<"idle" | "publishing" | "published" | "failed">("idle");
  // The page was saved elsewhere (another phone or tab) after this one loaded it. The owner's own edit stays on screen until
  // they choose: keep theirs, or take the other version (job 7: the latest version used to replace their typing at once).
  const [conflict, setConflict] = useState<{ mine: ProfileModel; latest: Draft } | null>(null);

  // Saved changes customers do not see yet. The draft read says it; every save after it sets it, a publish clears it.
  const [unpublished, setUnpublished] = useState(false);
  // The page's own news as guests have it (Today's news says what comes back after a news with an end).
  const [liveUpdate, setLiveUpdate] = useState<ProfileModel["update"] | null | undefined>(undefined);
  const savesRef = useRef(0);
  const markUnpublished = useCallback(() => { savesRef.current += 1; setUnpublished(true); }, []);

  const revisionRef = useRef(0);
  // The page as this phone last had it from the server: what differs from it is this phone's own change.
  const baseRef = useRef<ProfileModel | null>(null);
  const signedOutRef = useRef(false);
  const sequenceRef = useRef(0);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  // What the page closing or hiding needs: the saves not answered yet, and the one still waiting its turn.
  const onWayRef = useRef<ReturnType<typeof createSavesOnWay> | null>(null);
  const onWay = (onWayRef.current ??= createSavesOnWay());
  const waitingRef = useRef<ProfileModel | null>(null);
  const pushRef = useRef(() => {});
  // Order types and times asked for on their own screen and not confirmed yet (order-types-on-way.ts).
  const carriedRef = useRef<CarriedOrderTypes | null>(null);
  const closing = usePageClosing(() => pushRef.current());
  // Publish stops on these: how many saves failed, what the last failure said, and (without auto-save, whose saver keeps
  // its own) the edit still only on this screen. `clash`: the owner has yet to choose between it and another phone's.
  const failureRef = useRef<{ count: number; message: string }>({ count: 0, message: "" });
  const unsavedRef = useRef<{ content: ProfileModel; clash: boolean } | null>(null);
  // Auto-save mode only: the debounced saver; `persistRef` is the latest `persist`, which the saver calls.
  const autosaverRef = useRef<Autosaver<ProfileModel> | null>(null);
  const persistRef = useRef<(sequence: number | null, content: ProfileModel, keepalive: boolean) => Promise<boolean>>(() => Promise.resolve(false));
  if (autosaveMs !== undefined && !autosaverRef.current) {
    autosaverRef.current = createAutosaver<ProfileModel>({ delayMs: autosaveMs, save: (content, _saved, { keepalive }) => persistRef.current(null, content, keepalive) });
  }
  const onDraftChangedRef = useRef(onDraftChanged);
  onDraftChangedRef.current = onDraftChanged;
  // The language only words a message, so changing it must not reload the draft (that dropped the setup wizard's state and any unsaved edit).
  const localeRef = useRef(locale);
  localeRef.current = locale;

  /** The wizard keeps its own copy (onboarding/local-copy.ts). */
  const keeps = autosaveMs === undefined;
  /** A change the server has not taken stays on the phone. */
  const keepOnPhone = useCallback((content: ProfileModel, held = false) => {
    const base = baseRef.current;
    if (keeps && base) keepUnsent(businessId, pageId, { base, model: content, sent: [...onWay.sent(), content].map(contentPrint), ...(held ? { held: true } : {}) });
  }, [keeps, businessId, pageId, onWay]);
  const notKept = useCallback(() => { if (keeps) dropUnsent(businessId, pageId); }, [keeps, businessId, pageId]);
  const restoreRef = useRef<(copy: Unsent, latest: Draft, server: ProfileModel) => void>(() => undefined);

  const applyDraft = useCallback((next: Draft) => {
    const section = next.sections.find((item) => item.kind === "profile-view");
    if (!section || !section.content || typeof section.content !== "object") {
      throw new Error(pick(localeRef.current, "This page has no editable profile content.", "لا يحتوي هذا الملف على محتوى قابل للتحرير."));
    }
    revisionRef.current = next.draftRevision;
    onWay.forget();
    carriedRef.current = null;
    unsavedRef.current = null; // the screen shows the server's version again
    const loaded = normalizeProfileModel(section.content, next.direction);
    baseRef.current = loaded;
    setDraft(next);
    setModel(loaded);
    // An older Worker does not say: offer Publish rather than hide a waiting change.
    setUnpublished(next.unpublishedChanges ?? true);
    setLiveUpdate(next.publishedUpdate as ProfileModel["update"] | null | undefined);
    autosaverRef.current?.reset(loaded);
    return loaded;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const latest = await ownerGet<Draft>(businessId, pageId, "/draft");
      const server = applyDraft(latest);
      const copy = keeps ? readUnsent(businessId, pageId) : null;
      if (copy) restoreRef.current(copy, latest, server);
    } catch (error) {
      setLoadError(asError(error));
    } finally {
      setLoading(false);
    }
  }, [businessId, pageId, applyDraft, keeps]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Reads the draft again without the loading state, so the screens stay up (the new setup, when another page saved). */
  const refresh = useCallback(async () => { applyDraft(await ownerGet<Draft>(businessId, pageId, "/draft")); }, [businessId, pageId, applyDraft]);

  /** Saves `content`; true when the server took it. `sequence` is null in auto-save mode (the saver already sends only the latest). `keepalive` is for a page leave (skipped for a body over the keepalive limit); the live editor always asks
   *  for it, so a save started as the page is left still arrives. */
  const persist = useCallback(async (sequence: number | null, content: ProfileModel, keepalive = false): Promise<boolean> => {
    // A newer edit is already queued and carries everything this one changed, so skip the stale write.
    if (sequence !== null && sequence !== sequenceRef.current) return false;
    // Saving checks only the section being edited (the dialog does that). Completeness is checked at publish.
    setStatus("saving");
    const { sent, also } = orderTypesOnWay.carried(content, carriedRef.current);
    const sending = onWay.start(sent, revisionRef.current);
    const after = orderTypesOnWay.after(sending.after, also);
    const body = { expectedRevision: sending.expectedRevision, content: sent, ...(after ? { after } : {}) };
    /** Says why the save failed, and remembers it for Publish. */
    const failed = (message: string, clash = false, held = false) => {
      keepOnPhone(content, held);
      failureRef.current = { count: failureRef.current.count + 1, message };
      if (!autosaverRef.current) unsavedRef.current = { content, clash };
      setNotice(message);
    };
    /** The edit was dropped and the server's version loaded: nothing is left to save, but a waiting Publish must stop. */
    const dropped = (message: string) => {
      notKept();
      failureRef.current = { count: failureRef.current.count + 1, message };
      setNotice(message);
    };
    const taken = () => {
      baseRef.current = sent;
      signedOutRef.current = false;
      unsavedRef.current = null;
      notKept();
      markUnpublished();
      setStatus("saved");
      setNotice("");
      // "Nothing was published, your change isn't saved" is not true any more.
      setPublishIssue((issue) => (issue?.unsent ? null : issue));
      onDraftChangedRef.current?.();
      return true;
    };
    try {
      const result = await ownerPut<{ revision: number }>(businessId, pageId, "/sections/profile-view", body, { keepalive: (keepalive || !autosaverRef.current) && keepaliveFits(JSON.stringify(body)) });
      revisionRef.current = Math.max(revisionRef.current, result.revision);
      const newer = sending.newer();
      sending.settled();
      if (newer) { markUnpublished(); return newer; }
      return taken();
    } catch (error) {
      const newer = sending.newer();
      if (error instanceof OwnerConflictError) sending.settled();
      if (newer) return newer;
      if (error instanceof OwnerConflictError) {
        // Over the plan's photo limit is also a 409, but nothing changed elsewhere: say so (e2e Dec 15).
        const overLimit = error.code === "image_count_limit_exceeded";
        try {
          const latest = await ownerGet<Draft>(businessId, pageId, "/draft");
          if (!overLimit && autosaverRef.current) {
            // Auto-save never overwrites another phone's save: this section is reloaded from the server, which also drops the unsaved edit.
            applyDraft(latest);
            onDraftChangedRef.current?.();
            setStatus("idle");
            dropped(pick(localeRef.current, "This page was changed on another phone or tab, so the latest version was loaded.",
              "تغيّرت هذه الصفحة على هاتف أو تبويب آخر، فتم تحميل أحدث نسخة."));
            return false;
          }
          // What was refused is what the server already holds (it was sent twice): that is saved.
          const held = latest.sections?.find((item) => item.kind === "profile-view")?.content;
          if (!overLimit && held && stableJson(held) === stableJson(sent)) {
            revisionRef.current = latest.draftRevision;
            return taken();
          }
          if (!overLimit) {
            setStatus("error");
            setConflict({ mine: content, latest });
            failed(pick(locale, "This page was changed on another phone or tab. Your last change isn't saved yet.",
              "تغيّرت هذه الصفحة على هاتف أو تبويب آخر. آخر تعديل لك لم يُحفظ بعد."), true);
            return false;
          }
          applyDraft(latest);
          onDraftChangedRef.current?.();
          setStatus("idle");
          dropped(pick(locale, "You've reached the photo limit for your plan, so this photo wasn't added. Remove a photo first, or ask NexTap about a bigger plan.",
            "وصلت إلى حد الصور في باقتك، لذلك لم تُضف هذه الصورة. احذف صورة أولًا أو اسأل NexTap عن باقة أكبر."));
          // The refused photo was uploaded for this edit only; don't leave it stored and unused.
          void removeFreshUploads(businessId, pageId, unusedFreshUploads(JSON.stringify(content), JSON.stringify(latest)));
        } catch (reloadError) {
          setStatus("error");
          failed(asError(reloadError).message);
        }
        return false;
      }
      signedOutRef.current = error instanceof OwnerAccessError && error.status === 401;
      setStatus("error");
      failed(asError(error).message, false, signedOutRef.current);
      // A change the server refused by name would be refused again, so it is not kept to be sent later.
      if (!signedOutRef.current && !publishUnconfirmed(error)) notKept();
      return false;
    }
  }, [businessId, pageId, locale, applyDraft, keepOnPhone, notKept]);
  persistRef.current = persist;

  /** Queues a save. The queue waits for the answer, so the next save and Publish start from the revision it returns. As the
   *  page is closed or hidden the queue may never move again, so the save leaves at once (saves-on-way.ts). */
  const send = useCallback((content: ProfileModel): Promise<boolean> => {
    sequenceRef.current += 1;
    const sequence = sequenceRef.current;
    // Kept before it leaves: a reload or a closed app must not lose it.
    keepOnPhone(content);
    noteOnWay(businessId, pageId, 1);
    const done = () => noteOnWay(businessId, pageId, -1);
    if (onWay.unknown() && closing()) {
      waitingRef.current = null;
      const outcome = persist(sequence, content);
      void outcome.then(done, done);
      onWay.newest(outcome);
      queueRef.current = Promise.all([queueRef.current, outcome]).then(() => undefined);
      return outcome;
    }
    waitingRef.current = content;
    const outcome = queueRef.current.then(() => {
      if (waitingRef.current === content) waitingRef.current = null;
      return persist(sequence, content);
    });
    void outcome.then(done, done);
    queueRef.current = outcome.then(() => undefined);
    return outcome;
  }, [persist, onWay, closing, keepOnPhone, businessId, pageId]);

  // Closing or hiding the page sends the save still waiting its turn.
  pushRef.current = () => { if (waitingRef.current && onWay.unknown()) void send(waitingRef.current); };

  /** Shows the edit at once and saves it privately after earlier saves finish. */
  const commit = useCallback((next: ProfileModel): Promise<boolean> => {
    setPublishState("idle");
    setConflict(null);
    setModel(next);
    const autosaver = autosaverRef.current;
    if (autosaver) { autosaver.change(next); return autosaver.settled().then(() => true); }
    return send(next);
  }, [send]);

  /** Saves what is waiting now and resolves when saving is done. In auto-save mode `keepalive` is for a hidden tab or a closing page. */
  const flush = useCallback((options?: { keepalive?: boolean }): Promise<void> => (autosaverRef.current ? autosaverRef.current.flush(options?.keepalive === true) : queueRef.current), []);

  /** Resolves to true when the page went live (the onboarding wizard moves on only then). Never without the owner's last
   *  change: it stops when a save it waited for failed, and tries an earlier failed one once more first. */
  const publish = useCallback(async (): Promise<boolean> => {
    setPublishing(true);
    setLiveUrl(null);
    setPublishIssue(null);
    setPublishState("publishing");
    try {
      const before = failureRef.current.count;
      await flush();
      const earlier = unsavedRef.current;
      // After a clash only the owner may say which version to keep, so it is not sent again here.
      if (failureRef.current.count === before && earlier && !earlier.clash) await send(earlier.content);
      if (unsavedRef.current || failureRef.current.count !== before) {
        const { message } = failureRef.current;
        setNotice(message);
        // The setup wizard shows only the publish issue, not the notice.
        setPublishIssue(autosaverRef.current ? { message, missingSections: [] }
          : { message: pick(locale, "Nothing was published. Your last change isn't saved yet.", "لم يُنشر شيء. آخر تعديل لك لم يُحفظ بعد."), missingSections: [], unsent: true });
        setPublishState("failed");
        return false;
      }
      setNotice("");
      const saves = savesRef.current;
      const going = baseRef.current?.update;
      setLiveUrl(await publishEverything(businessId, pageId, revisionRef.current));
      // A change saved while this publish ran is still waiting.
      setUnpublished(savesRef.current !== saves);
      setLiveUpdate(going ?? null);
      setNotice(pick(locale, "Your page is published.", "تم نشر صفحتك."));
      setPublishState("published");
      return true;
    } catch (error) {
      setPublishIssue(publishIssueFrom(error, locale));
      setPublishState("failed");
      return false;
    } finally {
      setPublishing(false);
    }
  }, [businessId, pageId, locale, flush, send]);

  /** Other endpoints that write the profile draft (order types, Wi-Fi network) return the new draft revision; adopt it so the next save is not fenced out. */
  const adoptDraftRevision = useCallback((revision: number, patch?: Partial<ProfileModel>) => {
    revisionRef.current = revision;
    onWay.forget();
    if (patch && baseRef.current) baseRef.current = { ...baseRef.current, ...patch };
    markUnpublished();
    // What that endpoint wrote into the profile is taken into this screen's copy, or its next save would write the old value back.
    if (patch) setModel((current) => current && { ...current, ...patch });
  }, [markUnpublished]);

  /** The order types screen's change while it is unanswered (every page save carries it), or null. */
  const carryOrderTypes = useCallback((next: CarriedOrderTypes | null) => { carriedRef.current = next; }, []);
  /** What the order types will be if each unanswered page save lands. */
  const orderTypesSent = useCallback(() => orderTypesOnWay.sent(onWay.sent()), [onWay]);

  /** A change shown on screen that the server has not taken. */
  const hasUnsaved = useCallback(() => unsavedRef.current !== null, []);

  const dismissNotice = useCallback(() => { setNotice(""); setLiveUrl(null); }, []);

  /** After a conflict: save what this phone changed (in `content`, what it has become since) on top of the other save. */
  const keepMine = useCallback((content?: ProfileModel): Promise<boolean> => {
    if (!conflict) return Promise.resolve(false);
    const mine = content ?? conflict.mine;
    const section = conflict.latest.sections.find((item) => item.kind === "profile-view");
    const theirs = section?.content ? normalizeProfileModel(section.content, conflict.latest.direction) : null;
    const next = theirs && baseRef.current ? mergeDraft(baseRef.current, mine, theirs) : mine;
    baseRef.current = theirs ?? baseRef.current;
    onWay.forget();
    revisionRef.current = conflict.latest.draftRevision;
    return commit(next);
  }, [conflict, commit]);
  /** After a conflict: show the version saved elsewhere and drop the owner's unsaved edit. */
  const takeLatest = useCallback(() => {
    if (!conflict) return;
    applyDraft(conflict.latest);
    setConflict(null);
    notKept();
    setPublishIssue((issue) => (issue?.unsent ? null : issue));
    setStatus("idle");
    setNotice("");
    onDraftChangedRef.current?.();
  }, [conflict, applyDraft, notKept]);

  // A change kept from before a reload, or from an app that was closed on it. One stopped by a sign-out waits for a press.
  restoreRef.current = (copy, latest, server) => {
    const what = againstServer(copy, latest);
    if (what === "saved") return dropUnsent(businessId, pageId);
    const content = copy.model;
    // Already on its way (the page was read twice): shown, not sent again.
    if (what === "send" && !copy.held) return isOnWay(businessId, pageId) ? setModel(content) : void commit(content);
    const clash = what === "ask";
    const message = clash
      ? pick(localeRef.current, "This page was changed on another phone or tab. Your last change isn't saved yet.", "تغيّرت هذه الصفحة على هاتف أو تبويب آخر. آخر تعديل لك لم يُحفظ بعد.")
      : pick(localeRef.current, "Signed in again. Your change is not saved yet.", "تم تسجيل الدخول. تعديلك لم يُحفظ بعد.");
    if (clash) { baseRef.current = copy.base; setConflict({ mine: content, latest }); } else baseRef.current = server;
    unsavedRef.current = { content, clash };
    failureRef.current = { count: failureRef.current.count + 1, message };
    setModel(content);
    setStatus("error");
    setNotice(message);
  };

  // The connection is back: what it stopped is sent. Never after a sign-out, and never over another phone's change.
  useEffect(() => {
    if (!keeps) return;
    const again = () => {
      const unsent = unsavedRef.current;
      if (unsent && !unsent.clash && !signedOutRef.current) void send(unsent.content);
    };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [keeps, send]);

  // Signed in again over a change the sign-out stopped. Nothing is sent by itself; the old line would not be true any more.
  const back = useSignedInAgain();
  const unsent = back && signedOutRef.current && unsavedRef.current !== null;
  useEffect(() => {
    if (unsent) setNotice(pick(localeRef.current, "Signed in again. Your change is not saved yet.", "تم تسجيل الدخول. تعديلك لم يُحفظ بعد."));
  }, [unsent]);

  /** Why the last save that failed did, for the window that sent it. */
  const lastFailure = useCallback(() => failureRef.current.message, []);

  /** The draft revision the server holds as far as this screen knows (after the load and each save). */
  const savedRevision = useCallback(() => revisionRef.current, []);

  return { unpublished, liveUpdate, markUnpublished, draft, model, loading, loadError, status, notice, liveUrl, dismissNotice, conflict: conflict !== null, keepMine, takeLatest, publishing, publishState, publishIssue, reload: load, refresh, commit, publish, adoptDraftRevision, carryOrderTypes, orderTypesSent, flush, savedRevision, lastFailure, hasUnsaved };
}
