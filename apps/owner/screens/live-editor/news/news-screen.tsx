// Owns "Today's news" (docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md): the real news bar on top, changing while the owner
// types, one box, and "How long should guests see it?". "Until I remove it" is the page's own news: saved with the page and
// shown on Publish. A news with an end is a planned announcement that starts now, shown without publishing the page, so
// what is typed for it is never left in the page. Excludes drawing the picture (../picture), the clock sums (news-time.ts),
// the schedule calls (news-api.ts) and the hours themselves (../editors/hours-editor.tsx, `onOpenHours`).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { wallTime } from "@/apps/shared/clock";
import type { PageLanguage } from "@/workers/phase1-foundation/src/domain/profile-translations";
import type { Access } from "@/apps/owner/destinations";
import { LeaveGuard } from "@/apps/owner/leave-guard";
import { PublishingLabel, publishUnconfirmed, slowPublishText } from "@/apps/owner/publish-feedback";
import { scheduleRefusalText } from "@/apps/owner/schedule-labels";
import { utcToLocalInput } from "@/apps/owner/schedule-time";
import { pick } from "../copy";
import { ownerErrorText } from "@/apps/owner/error-text";
import { timeOf } from "../editors/hours-model";
import type { EditorContext } from "../editors/photo-picker";
import { sectionTitle } from "../editors/section-editor";
import { useCloseWarning } from "../leave-ask";
import { PagePicture } from "../picture/page-picture";
import type { PictureCut } from "../picture/picture-html";
import type { ProfileModel } from "../profile-model";
import type { PublishIssue } from "../publish";
import { ChoiceCard, TextBox, ValueLine, WordsBox } from "../question-screen/answers";
import { QuestionScreen } from "../question-screen/question-screen";
import { useProfileSave, type ProfileSaving } from "../question-screen/use-profile-save";
import { languageName, languagesShown, pageIn } from "../translations/language-view";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import { endNews, readPlanned, showNews } from "./news-api";
import { addDays, cafeZone, choiceForEnd, closingToday, endOfDay, hasHours, lastNightUntil, newsWords, rangesOn, running, wallNow, withPlannedWeek, type PlannedChange } from "./news-time";
import { forgetNewsChange, newsChangedAt, noteNewsChange, standingIn, withStanding, type Words } from "./standing";
import type { OldNews } from "./use-replace-old-news";

/** How long guests see the news. */
export type HowLong = "remove" | "close" | "day";

/** The longest a planned announcement takes (schedule-validation.ts). */
const MAX_NEWS = 500;
/** Only there so the guest page draws the bar while nothing is written. */
const NOTHING_YET = "…";

const withAll = (model: ProfileModel, words: Words): ProfileModel =>
  (Object.entries(words) as Array<[PageLanguage, string]>).reduce((next, [language, message]) => withStanding(next, language, message.trim()), model);

/** A date as the owner reads it, with Latin digits like the time boxes. */
function dayName(date: string, locale: "en" | "ar"): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" })
    .format(new Date(`${date}T00:00:00Z`));
}

function emptyPlace(words: string): (doc: Document) => void {
  return (doc) => {
    const bar = doc.querySelector(".update .tape");
    if (!bar) return;
    const place = doc.createElement("p");
    place.setAttribute("style", "border:2px dashed currentColor;border-radius:12px;margin:6px;padding:12px;text-align:center;opacity:.7;font:400 15px/1.4 system-ui,sans-serif");
    place.textContent = words;
    bar.replaceChildren(place);
    bar.setAttribute("style", "height:auto;animation:none");
    bar.closest<HTMLElement>(".update")?.style.setProperty("height", "auto");
  };
}

/** What did not get through: the words under the screen, and what "Try again" repeats (none for a refusal). */
type Failure = { message: string; retry?: "send" | "stop" | "behind"; keep?: string | undefined };

export type NewsPublish = {
  run: () => void;
  state: "idle" | "publishing" | "published" | "failed";
  publishing: boolean;
  slow: boolean;
  /** Saved changes customers do not see yet. */
  unpublished: boolean;
  neverPublished: boolean;
  issue: PublishIssue | null;
  /** The page's own news as guests have it without a news with an end; undefined when the app cannot tell. */
  live?: ProfileModel["update"] | null | undefined;
  onOpen: (section: string) => void;
};

export function NewsScreen({ ctx, model, saving, trouble, publish, old, access, pageZone, onBack, onOpenHours }: {
  ctx: EditorContext;
  model: ProfileModel;
  saving: Omit<ProfileSaving, "onSaved"> & { onSaved: () => void };
  trouble?: ReactNode;
  publish: NewsPublish;
  /** The news with an end that a published change of the page's news replaces (use-replace-old-news.ts). */
  old?: OldNews | undefined;
  /** A team member's switches on this page; null for the owner. */
  access: Access;
  /** The page's own time zone, used when the profile holds none. */
  pageZone?: string | undefined;
  onBack: () => void;
  /** Today's part of Opening hours. */
  onOpenHours: () => void;
}) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const { save, settle, state } = useProfileSave(saving);
  const languages = languagesShown(model);
  const first = languages[0]!;
  const second = languages[1];
  const canPlan = !access || access.has("schedule:manage");
  const canPublish = !access || access.has("page:publish");

  const [typed, setTyped] = useState<Words>({});
  const typedRef = useRef(typed);
  typedRef.current = typed;
  const write = (next: Words) => { typedRef.current = next; setTyped(next); };
  const modelRef = useRef(model);
  modelRef.current = model;
  const textIn = (language: PageLanguage) => typedRef.current[language] ?? standingIn(modelRef.current, language);

  const [howLong, setHowLong] = useState<HowLong>("remove");
  const howLongRef = useRef(howLong);
  howLongRef.current = howLong;
  const timed = howLong !== "remove";
  /** The page's own news before this visit, or as last published from here: a news with an end goes back to it. */
  const [before, setBefore] = useState<Words>(() => Object.fromEntries(languages.map((language) => [language, standingIn(model, language)])));
  const [removed, setRemoved] = useState<{ words: Words; before: Words } | null>(null);
  const [day, setDay] = useState("");
  const [secondOpen, setSecondOpen] = useState(false);
  const [pictured, setPictured] = useState<PageLanguage>(first);

  const [planned, setPlanned] = useState<PlannedChange[] | null>(null);
  const [plannedFailed, setPlannedFailed] = useState(false);
  async function loadPlanned(): Promise<PlannedChange[] | null> {
    if (!canPlan) return null;
    try {
      const items = await readPlanned(ctx);
      setPlanned(items);
      setPlannedFailed(false);
      // The one the box was writing has been ended since (here, or on another phone): the next send is a new one.
      const written = items.find((item) => item.id === sentRef.current?.id);
      if (written && (written.cancelledAt || written.state === "cancelled" || written.state === "completed")) {
        sentRef.current = null;
        setSent(null);
      }
      return items;
    } catch {
      setPlannedFailed(true);
      return null;
    }
  }
  useEffect(() => { void loadPlanned().then((found) => { if (found && canPublish) holdShown(found); }); }, []);
  useEffect(() => { if (old?.tried) void loadPlanned(); }, [old?.tried]);

  const now = new Date();
  const zone = cafeZone(model, pageZone);
  const today = wallNow(zone, now).date;
  const items = planned ?? [];
  const page = withPlannedWeek(model, items, zone, now);
  const override = running(items, "availability_override", now).at(-1);
  const overrideState = (override?.published as { state?: string } | undefined)?.state;
  const closing = closingToday(page, zone, now, overrideState === "closed");
  const news = running(items, "announcement", now);
  const onShow = news.at(-1);

  // What this visit sent as a news with an end; a second send writes the same one. `unanswered`: the last try got no
  // answer and may have landed, so the next one reads what is there first.
  const sentRef = useRef<{ id: string; saved: PlannedChange | null; choice: string; endsAtUtc: string; unanswered?: boolean } | null>(null);
  const [sent, setSent] = useState<{ signature: string; online: boolean } | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const unreached = (retry: NonNullable<Failure["retry"]>, keep?: string) => setFailure({ message: ownerErrorText("offline", "", locale), retry, keep });
  const failed = (error: unknown, retry: NonNullable<Failure["retry"]>, keep?: string) => {
    if (publishUnconfirmed(error)) unreached(retry, keep);
    else setFailure({ message: scheduleRefusalText(error, locale) });
  };
  const signatureOf = (words: string, long: HowLong, on: string) => JSON.stringify([words.trim(), long, long === "day" ? on : ""]);
  const signature = signatureOf(textIn(first), howLong, day);
  const shownNow = sent?.signature === signature;
  const unsent = timed && !shownNow && textIn(first).trim() !== "" && textIn(first).trim() !== (before[first] ?? "").trim();

  /** A news with an end that guests see now is put in the box with its "how long", so changing its words or its end
   *  changes that news. Left alone once the owner has started, or while their own newer words wait for Publish. */
  function holdShown(found: PlannedChange[]) {
    if (Object.keys(typedRef.current).length || howLongRef.current !== "remove" || sentRef.current) return;
    const shown = running(found, "announcement", new Date()).at(-1);
    if (!shown?.endsAtUtc || newsChangedAt(ctx.pageId, modelRef.current)) return;
    const at = new Date();
    const choice = choiceForEnd(shown.endsAtUtc, closingToday(withPlannedWeek(modelRef.current, found, zone, at), zone, at).at, zone);
    const words = newsWords(shown, first);
    // The second language has no words of its own for it: left empty, so old ones do not come back beside the new.
    write({ [first]: words, ...(second ? { [second]: "" } : {}) });
    howLongRef.current = choice.howLong;
    setHowLong(choice.howLong);
    setDay(choice.day);
    const signed = signatureOf(words, choice.howLong, choice.day);
    sentRef.current = { id: shown.id, saved: shown, choice: `${choice.howLong}|${choice.day}`, endsAtUtc: shown.endsAtUtc };
    setSent({ signature: signed, online: true });
  }

  const touched = Object.keys(typed).length > 0;
  /** Puts what is typed into the page's own news. A news with an end never goes there. */
  async function saveTyped(): Promise<boolean> {
    const current = modelRef.current;
    if (howLongRef.current !== "remove" || !Object.keys(typedRef.current).length) return settle(current);
    const next = withAll(current, typedRef.current);
    write({});
    if (next === current) return settle(current);
    noteNewsChange(ctx.pageId, current);
    setRemoved(null);
    modelRef.current = next;
    return save(next);
  }
  const leaving = useRef(() => {});
  leaving.current = () => { if (howLongRef.current === "remove" && Object.keys(typedRef.current).length) void saveTyped(); };
  useEffect(() => () => { leaving.current(); }, []);
  useSaveOnPageLeave(() => leaving.current());
  useCloseWarning(() => unsent || (!timed && touched));

  // Published from here: that is now the page's news.
  const published = publish.state === "published" && !publish.unpublished && !touched;
  useEffect(() => {
    if (publish.state === "published" && !publish.unpublished) setBefore(Object.fromEntries(languages.map((language) => [language, standingIn(modelRef.current, language)])));
  }, [publish.state, publish.unpublished]);

  // A finger on one of the "how long" cards takes the focus from the box before the choice is known: saving there would put
  // words meant for a news with an end into the page. The choice itself saves when it is "Until I remove it".
  const pressedChoiceAt = useRef(0);
  const leftBox = () => { if (Date.now() - pressedChoiceAt.current > 1000) void saveTyped(); };
  function choose(next: HowLong) {
    pressedChoiceAt.current = 0;
    setFailure(null);
    if (next !== "remove" && howLongRef.current === "remove") {
      // The box keeps its words; the page's own news goes back to what it was.
      const box = Object.fromEntries(languages.map((language) => [language, textIn(language)]));
      howLongRef.current = next;
      write(box);
      const back = withAll(modelRef.current, before);
      if (back !== modelRef.current) { modelRef.current = back; void save(back); }
      setRemoved(null);
    }
    howLongRef.current = next;
    setHowLong(next);
    if (next === "remove") void saveTyped();
  }

  /** Removed on purpose: choosing an end afterwards must not bring the news back, so it is no longer the one before. */
  function removeNews() {
    const had = Object.fromEntries(languages.map((language) => [language, textIn(language)]));
    write({});
    const next = withAll(modelRef.current, Object.fromEntries(languages.map((language) => [language, ""])));
    setRemoved({ words: had, before });
    setBefore(Object.fromEntries(languages.map((language) => [language, ""])));
    noteNewsChange(ctx.pageId, modelRef.current);
    modelRef.current = next;
    void save(next);
  }
  function undoRemove() {
    if (!removed) return;
    const next = withAll(modelRef.current, removed.words);
    setBefore(removed.before);
    setRemoved(null);
    modelRef.current = next;
    void save(next);
  }

  async function send() {
    if (sending) return;
    const words = textIn(first).trim();
    if (!words) return setFailure({ message: t("Write the news first.", "اكتب الخبر أولًا.") });
    if (howLong === "day" && !day) return setFailure({ message: t("Pick the day first.", "اختر اليوم أولًا.") });
    setSending(true);
    setFailure(null);
    if (sentRef.current?.unanswered && !(await loadPlanned())) {
      unreached("send");
      return setSending(false);
    }
    const at = new Date();
    const prior = sentRef.current;
    const choice = `${howLong}|${howLong === "day" ? day : ""}`;
    // Only the words changed: the end stays as it was set.
    const endsAtUtc = prior?.choice === choice && Date.parse(prior.endsAtUtc) > at.getTime() ? prior.endsAtUtc
      : howLong === "day" ? endOfDay(day, zone) : closingToday(page, zone, at, overrideState === "closed").at;
    if (Date.parse(endsAtUtc) <= at.getTime()) {
      setFailure({ message: t("That day has passed. Pick another.", "هذا اليوم مضى. اختر يومًا آخر.") });
      return setSending(false);
    }
    const ended = Boolean(prior?.saved?.endsAtUtc && Date.parse(prior.saved.endsAtUtc) <= at.getTime());
    const attempt = { id: prior && !ended ? prior.id : crypto.randomUUID(), saved: ended ? null : prior?.saved ?? null, choice, endsAtUtc, unanswered: false };
    sentRef.current = attempt;
    let written: PlannedChange | null = null;
    try {
      // Each try has its own save key: what it writes on may have moved since the last one.
      const result = await showNews(ctx, {
        id: attempt.id, saved: attempt.saved, message: { [languages.length > 1 ? first : model.language]: words },
        startsAtUtc: at.toISOString(), endsAtUtc, timezone: zone, saveKey: crypto.randomUUID(),
      }, (saved) => { written ??= saved; attempt.saved = saved; });
      setSent({ signature, online: result.pagePublished });
      await replaceOthers(attempt.id);
    } catch (error) {
      // With no answer it may be on the page already: read what is there before saying anything. Only a publish that went
      // through after this save counts, since the words alone may be there from before, with the old end.
      const fresh = await loadPlanned();
      const mine = fresh?.find((item) => item.id === attempt.id);
      if (mine) attempt.saved = mine;
      const after = written as PlannedChange | null;
      if (publishUnconfirmed(error) && after && mine && mine.generation > after.generation
        && running(fresh!, "announcement", new Date()).some((item) => item.id === attempt.id)) {
        setSent({ signature, online: !publish.neverPublished });
        await replaceOthers(attempt.id);
      } else {
        attempt.unanswered = publishUnconfirmed(error);
        failed(error, "send");
      }
    } finally {
      setSending(false);
    }
  }

  /** The news just sent is the only one: an older one would come back when it ends. What stays is said on the screen. */
  async function replaceOthers(keep: string) {
    forgetNewsChange(ctx.pageId);
    setFailure(null);
    try {
      await endNews(ctx, { keep });
    } catch (error) {
      failed(error, "behind", keep);
    }
    await loadPlanned();
  }

  const [stopping, setStopping] = useState(false);
  /** Ends the news guests see; with `keep`, the older ones behind it. */
  async function stop(keep?: string) {
    setStopping(true);
    setFailure(null);
    try {
      await endNews(ctx, keep ? { keep } : {});
      if (!keep) {
        // The box held the ended one: it goes back to the page's own news. Newer words typed there stay.
        if (shownNow) { write({}); howLongRef.current = "remove"; setHowLong("remove"); }
        sentRef.current = null;
        setSent(null);
      }
    } catch (error) {
      failed(error, keep ? "behind" : "stop", keep);
    }
    await loadPlanned();
    setStopping(false);
  }

  const retry = failure?.retry && (() => {
    if (failure.retry === "send") void send();
    else void stop(failure.retry === "behind" ? failure.keep : undefined);
  });

  /** "6:00 PM" today, "the end of Sunday 28 December", or the day and time. */
  function untilWords(iso: string | null | undefined): string {
    if (!iso) return t("you stop it", "أن توقفه");
    const local = utcToLocalInput(iso, zone), date = local.slice(0, 10), time = local.slice(11, 16);
    if (time === "00:00") {
      const last = addDays(date, -1);
      return last === today ? t("midnight", "منتصف الليل") : t(`the end of ${dayName(last, locale)}`, `آخر يوم ${dayName(last, locale)}`);
    }
    return date === today ? wallTime(time, locale) : t(`${dayName(date, locale)}, ${wallTime(time, locale)}`, `${dayName(date, locale)}، ${wallTime(time, locale)}`);
  }

  function goesAway(): string {
    if (howLong === "day") return day ? t(`at the end of ${dayName(day, locale)}`, `آخر يوم ${dayName(day, locale)}`) : t("at the end of that day", "آخر ذلك اليوم");
    if (!closing.closes) return t("at midnight", "منتصف الليل");
    return t(`at ${wallTime(closing.time, locale)}, when you close`, `الساعة ${wallTime(closing.time, locale)} عند الإغلاق`);
  }

  // What guests see again after this one ends: the page's own news as published. A change or removal that is still
  // waiting for Publish has not reached them, so the old words would come back.
  const liveIn = (language: PageLanguage) => (publish.live === undefined ? before[language] ?? ""
    : publish.live === null ? "" : standingIn({ ...model, update: publish.live }, language)).trim();
  const earlier = liveIn(first);
  const staysOld = publish.live !== undefined && languages.some((language) => liveIn(language) !== "" && liveIn(language) !== standingIn(model, language).trim());
  const behind = shownNow && news.some((item) => item.id !== sentRef.current?.id);
  const ownChanged = !timed && (languages.some((language) => textIn(language).trim() !== (before[language] ?? "").trim()) || Boolean(newsChangedAt(ctx.pageId, model)));

  /** What guests see of the hours today. */
  function todayWords(): string {
    if (override && overrideState) {
      const words = overrideState === "closed" ? t("Closed", "مغلق") : t("Open", "مفتوح");
      return t(`${words} until ${untilWords(override.endsAtUtc)} (planned change)`, `${words} حتى ${untilWords(override.endsAtUtc)} (تغيير مجدول)`);
    }
    if (!hasHours(page)) return t("No opening hours yet", "لا توجد مواعيد بعد");
    const night = lastNightUntil(page, zone, now);
    const ranges = rangesOn(page, today);
    const between = ([start, end]: [number, number]) => (start === 0 && end === 1440 ? t("all day", "طوال اليوم")
      : t(`${wallTime(timeOf(start), locale)} to ${wallTime(timeOf(end % 1440), locale)}`, `من ${wallTime(timeOf(start), locale)} إلى ${wallTime(timeOf(end % 1440), locale)}`));
    const later = ranges.map(between).join(t(", ", "، "));
    if (night) {
      const open = t(`Open until ${wallTime(night, locale)}`, `مفتوح حتى ${wallTime(night, locale)}`);
      return ranges.length ? t(`${open}, then ${later}`, `${open}، ثم ${later}`) : open;
    }
    return ranges.length ? t(`Open, ${later}`, `مفتوح ${later}`) : t("Closed today", "مغلق اليوم");
  }

  const hidden = (model.hiddenSections ?? []).includes("update");
  const shownLanguage = languages.includes(pictured) && !timed ? pictured : first;
  const shownText = textIn(shownLanguage).trim();
  const drawn = useMemo(() => {
    const base = pageIn(withStanding(model, shownLanguage, shownText), shownLanguage);
    return {
      ...base,
      update: { label: base.update?.label ?? "", age: base.update?.age ?? "", message: shownText || NOTHING_YET },
      // A hidden part is still shown here, to the owner.
      ...(base.hiddenSections ? { hiddenSections: base.hiddenSections.filter((id) => id !== "update") } : {}),
    };
  }, [model, shownLanguage, shownText]);
  const placeWords = t("Your news will show here", "خبرك سيظهر هنا");
  const cut = useMemo<PictureCut>(() => ({ target: ".update .tape", head: false, ...(shownText ? {} : { adjust: emptyPlace(placeWords) }) }), [shownText, placeWords]);

  const standing = languages.some((language) => textIn(language).trim());
  const waiting = publish.unpublished || touched;
  const box = (language: PageLanguage, label: string) => ({
    dir: (language === "ar" ? "rtl" : "ltr") as "rtl" | "ltr", lang: language, label, maxLength: MAX_NEWS, value: textIn(language),
    onFocus: () => setPictured(language),
    onBlur: leftBox,
  });
  const type = (language: PageLanguage, text: string) => { setFailure(null); write({ ...typedRef.current, [language]: text }); };
  const inLanguage = (language: PageLanguage) => (language === "ar" ? t("Also in Arabic", "وبالعربية أيضًا") : t("Also in English", "وبالإنجليزية أيضًا"));
  const timedOff = !canPlan || !canPublish || planned === null;

  const line = (words: string, done = false, mark?: { help: string }) => (
    <p data-help={mark?.help} role="status" aria-live="polite" className="flex items-center justify-center gap-1.5 text-center text-sm text-balance text-muted-foreground">
      {done && <Check aria-hidden="true" className="size-4 shrink-0" />}{words}
    </p>
  );
  const main = (label: ReactNode, onPress: () => void, busy = false) => (
    <Button type="button" size="touch-lg" data-help="editor.done" disabled={busy} aria-busy={busy}
      className="w-full text-base font-semibold transition-transform active:scale-[0.98] motion-reduce:transition-none" onClick={onPress}>{label}</Button>
  );
  const done = async () => { if (await saveTyped()) onBack(); };

  const action = timed ? (
    <>
      {publish.issue && <p role="alert" className="text-center text-sm text-destructive">{publish.issue.message}</p>}
      {shownNow && line(sent!.online ? t("Guests see it now.", "يراه العملاء الآن.")
        : t("Saved. Your page is not online yet, so guests see it after you publish your page.", "تم الحفظ. صفحتك ليست على الإنترنت بعد، لذلك يراه العملاء بعد نشرها."), true, { help: "news.live" })}
      {behind && canPublish && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-2 text-sm text-destructive">
          <p>{t("An older news is still behind this one.", "ما زال خبر أقدم خلف هذا الخبر.")}</p>
          {failure?.retry !== "behind" && <Button type="button" variant="outline" className="min-h-11 text-foreground" disabled={stopping} onClick={() => void stop(sentRef.current?.id)}>{t("Remove it", "احذفه")}</Button>}
        </div>
      )}
      {/* Beside the button, not under the choices, where a phone hides it below the fold. */}
      {!shownNow && staysOld && (
        <div role="alert" data-testid="news-old-stays" className="grid justify-items-center gap-1 text-center text-sm text-balance">
          <p className="font-medium">{t("Your old news comes back afterwards, because you have not published your change to it.",
            "سيعود خبرك القديم بعده، لأنك لم تنشر تعديلك أو حذفك.")}</p>
          <Button type="button" variant="outline" disabled={publish.publishing} className="min-h-11" onClick={publish.run}>
            {publish.publishing ? <PublishingLabel locale={locale} /> : t("Publish my page first", "انشر صفحتي أولًا")}
          </Button>
        </div>
      )}
      {shownNow ? main(t("Done", "تم"), onBack)
        : main(sending ? t("Sending…", "جارٍ الإرسال…") : t("Show it to guests", "إظهاره للعملاء"), () => void send(), sending)}
    </>
  ) : (
    <>
      {publish.issue && (
        <div role="alert" className="grid gap-2 text-sm text-destructive">
          <p>{publish.issue.message}</p>
          {publish.issue.missingSections.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {publish.issue.missingSections.map((section) => (
                <Button key={section} type="button" variant="outline" className="min-h-11" onClick={() => publish.onOpen(section)}>{sectionTitle(section, locale, false)}</Button>
              ))}
            </div>
          )}
        </div>
      )}
      {publish.slow && <p role="status" className="text-center text-sm">{slowPublishText(locale)}</p>}
      {old?.failed && canPublish && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-2 text-sm text-destructive">
          <p>{old.offline ? `${ownerErrorText("offline", "", locale)} ${t("The old news may still be showing.", "قد يكون الخبر القديم ما زال ظاهرًا.")}`
            : t("The old news is still on your page.", "الخبر القديم ما زال على صفحتك.")}</p>
          <Button type="button" variant="outline" className="min-h-11 text-foreground" onClick={old.retry}>{t("Try again", "حاول مرة أخرى")}</Button>
        </div>
      )}
      {state.status === "saving" ? line(t("Saving…", "جارٍ الحفظ…"))
        : old?.ending ? line(t("Removing the old news…", "جارٍ إزالة الخبر القديم…"))
        : published ? line(!canPlan ? t("Published. If a news with an end is showing, yours shows after it.", "تم النشر. إذا كان خبر بموعد انتهاء ظاهرًا، يظهر خبرك بعده.")
          : onShow ? t("Published. Guests still see the news above.", "تم النشر. ما زال العملاء يرون الخبر أعلاه.")
            : t("Published. Guests see it now.", "تم النشر. يراه العملاء الآن."), true, { help: "news.live" })
          : removed ? (
            <div className="flex items-center justify-center gap-2">
              {line(canPublish ? t("Removed. Guests stop seeing it after you publish.", "تم الحذف. يختفي من صفحتك بعد النشر.")
                : t("Removed. Someone who can publish has to publish it.", "تم الحذف. يلزم أن ينشره من له صلاحية النشر."), true)}
              <Button type="button" variant="link" className="min-h-11 shrink-0 px-1 font-semibold underline" onClick={undoRemove}>{t("Undo", "تراجع")}</Button>
            </div>
          ) : state.status === "saved" ? line(canPublish ? t("Saved. Customers see it after you publish.", "تم الحفظ. يراه العملاء بعد النشر.")
              : t("Saved. Someone who can publish has to publish it.", "تم الحفظ. يلزم أن ينشره من له صلاحية النشر."), true, canPublish ? undefined : { help: "pages.ask-publisher" })
            : !canPublish && waiting ? line(t("Someone who can publish has to publish it.", "يلزم أن ينشره من له صلاحية النشر."), false, { help: "pages.ask-publisher" }) : null}
      {canPublish && (waiting || publish.publishing) && !published
        ? main(publish.publishing ? <PublishingLabel locale={locale} /> : t("Publish", "نشر"), () => void saveTyped().then((ok) => { if (ok) publish.run(); }), publish.publishing)
        : main(t("Done", "تم"), () => void done())}
    </>
  );

  return (
    <QuestionScreen locale={locale} testId="page-news" name={t("Today's news", "خبر اليوم")} onBack={onBack}
      title={t("What is new today?", "ما الجديد اليوم؟")} save={failure ? { status: "error", message: failure.message, retry } : state.status === "error" ? state : { status: "idle" }} trouble={trouble}
      action={action} onDone={async () => true}
      picture={<PagePicture key={shownLanguage} businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={drawn} cut={cut} testId="news-picture" help="news.picture"
        title={t("The news bar on your page", "شريط الأخبار في صفحتك")} maxHeight="max(110px, 22dvh)" />}>
      <LeaveGuard locale={locale} unsaved={() => unsent}
        screenOf={(path, at) => `${path}|${(at as { pageDepth?: number } | null)?.pageDepth ?? 0}`} />
      {hidden && <p role="status" className="text-sm text-muted-foreground">{t("This part is hidden, so guests do not see it now.", "هذا الجزء مخفي، لذلك لا يراه العملاء الآن.")}</p>}
      {onShow && (
        <div className="grid gap-1 rounded-xl bg-muted p-3 text-sm" data-testid="news-on-show">
          <p>{t(`Guests see this now, until ${untilWords(onShow.endsAtUtc)}:`, `يرى العملاء هذا الآن حتى ${untilWords(onShow.endsAtUtc)}:`)}</p>
          <p dir="auto" className="font-semibold">{newsWords(onShow, first)}</p>
          {canPublish && (timed ? unsent : ownChanged) && <p>{t("Your new words will replace it.", "سيحلّ كلامك الجديد محلّه.")}</p>}
          {canPublish && (
            <Button type="button" variant="link" disabled={stopping} className="min-h-11 justify-self-start px-0 font-semibold underline" onClick={() => void stop()}>
              {t("Stop it now", "إيقافه الآن")}
            </Button>
          )}
        </div>
      )}
      <WordsBox id="news-message" rows={2} className="min-h-16" quiet enterKeyHint="done"
        {...box(first, t("Your news", "خبرك"))} placeholder={first === "ar" ? "مثال: المخبوزات الطازجة جاهزة الساعة 7:30 ص." : "For example: Fresh pastries are out at 7:30 AM."}
        onChange={(event) => type(first, event.target.value)} />
      {second && !timed && (
        <>
          <ValueLine label={inLanguage(second)} value={textIn(second).trim() || t("Not written yet", "لم يُكتب بعد")} open={secondOpen} onPress={() => setSecondOpen(!secondOpen)} />
          {secondOpen && <TextBox id="news-message-second" {...box(second, t(`Your news in ${languageName(second, "en")}`, `خبرك ${second === "ar" ? "بالعربية" : "بالإنجليزية"}`))}
            onChange={(event) => type(second, event.target.value)} />}
        </>
      )}
      {second && timed && <p className="text-sm text-muted-foreground">{t("Everyone sees these words, in both languages of your page.", "يرى الجميع هذا الكلام، في لغتي صفحتك.")}</p>}
      {!timed && standing && (
        <Button type="button" variant="link" className="min-h-11 justify-self-start self-start px-0 text-sm underline" onClick={removeNews}>{t("Remove the news", "حذف الخبر")}</Button>
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-base font-semibold">{t("How long should guests see it?", "إلى متى يراه العملاء؟")}</legend>
        <div role="radiogroup" aria-label={t("How long should guests see it?", "إلى متى يراه العملاء؟")} className="grid gap-2"
          onPointerDownCapture={() => { pressedChoiceAt.current = Date.now(); }}>
          <ChoiceCard role="radio" on={howLong === "remove"} label={t("Until I remove it", "إلى أن أحذفه")} onPress={() => choose("remove")} />
          <ChoiceCard role="radio" on={howLong === "close"} disabled={timedOff} label={t("Until we close today", "إلى أن نغلق اليوم")}
            note={closing.closes ? wallTime(closing.time, locale) : t("Midnight", "منتصف الليل")} onPress={() => choose("close")} />
          <ChoiceCard role="radio" on={howLong === "day"} disabled={timedOff} label={t("Until a day I pick", "إلى يوم أختاره")} onPress={() => choose("day")}>
            {howLong === "day" && (
              <input type="date" aria-label={t("The last day", "آخر يوم")} min={today} value={day} onChange={(event) => { setFailure(null); setDay(event.target.value); }}
                className="h-12 w-full rounded-xl border-2 border-input bg-background px-3 text-base" />
            )}
          </ChoiceCard>
        </div>
      </fieldset>
      {(!canPlan || !canPublish) && (
        <p className="text-sm text-muted-foreground">{t("An end needs the owner, or someone with Planned changes and Publish changes.", "تحديد نهاية للخبر يحتاج المالك، أو من له صلاحيتا «التغييرات المجدولة» و«نشر التغييرات».")}</p>
      )}
      {canPlan && canPublish && plannedFailed && planned === null && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p>{t("Could not check your planned changes.", "تعذر التأكد من التغييرات المجدولة.")}</p>
          <Button type="button" variant="outline" className="min-h-11 text-foreground" onClick={() => void loadPlanned()}>{t("Try again", "حاول مرة أخرى")}</Button>
        </div>
      )}
      {timed ? !shownNow && (
        <p className="rounded-xl bg-muted p-3 text-sm" data-testid="news-note">
          {t(`Guests see it right away. It goes away by itself ${goesAway()}.`, `يراه العملاء فورًا، ويختفي وحده ${goesAway()}.`)}
          {earlier && <> {t("Then they see your earlier news again:", "بعدها يرون خبرك السابق:")} <bdi className="font-semibold">“{earlier}”</bdi></>}
        </p>
      ) : (
        <div className="mt-auto grid gap-1 rounded-xl bg-muted p-3" data-testid="news-today">
          <p className="text-xs text-muted-foreground">{publish.unpublished ? (canPublish ? t("Today, after you publish", "اليوم، بعد النشر") : t("Today, after publishing", "اليوم، بعد النشر")) : t("Today guests see", "يرى العملاء اليوم")}</p>
          <p className="text-base font-semibold">{todayWords()}</p>
          <p className="text-xs text-muted-foreground">{t("Closed or different hours today?", "هل أنت مغلق أو بمواعيد مختلفة اليوم؟")}</p>
          <button type="button" data-help="news.hours" onClick={() => { void saveTyped(); onOpenHours(); }}
            className="flex min-h-11 items-center gap-1 justify-self-start text-sm font-semibold underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            {t("Change opening hours", "تغيير مواعيد العمل")}<ChevronRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
          </button>
        </div>
      )}
    </QuestionScreen>
  );
}
