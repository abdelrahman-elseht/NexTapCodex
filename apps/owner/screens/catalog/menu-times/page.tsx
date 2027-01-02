// Owns the Menu times page of Products: the day as a bar, the warnings that never block, a row for each time and
// special menu, what guests see on the coming days, and the New time and Special menu windows and delete question. It changes the menu draft through `apply`, which saves it at once
// (../use-menu-times-save.ts). Lazy loaded (lazy.tsx).
import { Fragment, useEffect, useState, type RefObject } from "react";
import { TriangleAlert } from "lucide-react";
import { cn } from "@/apps/shared/utils";
import { FeatureLock, lockedByPro, lockedTier, ProLock, type PlanFeatureState } from "@/apps/owner/plan-features";
import { MAX_MENU_TIMES, USUAL, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { isSkip, onMenu } from "@/workers/phase1-foundation/src/domain/special-menu-change";
import { cafeNow, isOver } from "@/workers/phase1-foundation/src/domain/special-menu-days";
import type { CatalogCategory, CatalogDraft, Locale } from "../catalog-model";
import { axisOf, closedOn, dayStart, emptyHours, merge, onAxis, openWeek, outsideHours, runsIn, stoppedIn, stretches, todaysView, viewsOf, type HoursContent, type Outside, type View, type Week } from "./day";
import { DayBar } from "./day-bar";
import { DeleteTime } from "./delete-time";
import { menuAgain, menuForm, newMenu, savedMenu, type MenuForm, type MenuStart } from "./menu-form";
import { MenuRow, SkipLines } from "./menu-row";
import { MenuSheet, MenuStarts } from "./menu-sheet";
import { spanWords } from "./menu-words";
import { asMenu, bringBack, endMenu, isMenu, nextDates, skipNext, skipsOf } from "./menus";
import { cafeDate, onlyAt, removeTime, toggleSection, withTime } from "./model";
import { NEW_MENU } from "./new-buttons";
import { TimeRow } from "./time-row";
import { TimeSheet, type Typed } from "./time-sheet";
import { WhatRuns } from "./what-runs";
import { andWords, clockWords, datesWords, dayName, hoursWords, listWords, rangeWords, say, timeName, WEEK } from "./words";

type Props = {
  businessId: string; pageId: string; locale: Locale; pageLanguage: Locale | undefined;
  /** The menu as shown; `products` without one being deleted. */
  draft: CatalogDraft;
  plan: PlanFeatureState | null | undefined;
  hours: HoursContent;
  /** The café's clock: "today" is its day. */
  timeZone: string;
  /** The window open: "new", "menu" (a new special menu), or the id of the time being changed. It is in the address, so Back closes it. */
  open: string | null; onOpen: (id: string) => void; onClose: () => void;
  /** Keeps what the window holds when Back closes it, as the new-product window does. */
  typed: RefObject<Typed | null>;
  /** Changes the menu and saves it; `said` stands beside Undo. */
  apply: (change: (draft: CatalogDraft) => CatalogDraft, said: Record<Locale, string>) => void;
  onDirty?: ((dirty: boolean) => void) | undefined;
};

const saved = (time: MenuTime) => ({ en: `${timeName(time, "en")} saved`, ar: `تم حفظ ${timeName(time, "ar")}` });

export default function MenuTimesPage({ businessId, pageId, locale, pageLanguage, draft, plan, hours, timeZone, open, onOpen, onClose, typed, apply, onDirty }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  // The occasion picked in the Special menu window, which then asks the rest.
  const [starting, setStarting] = useState<MenuStart | null>(null);
  // Special menus have rows of their own; the bar, the days switch and the warnings are about the usual day.
  const all = draft.menuTimes ?? [], listed = all.filter((time) => !isSkip(time));
  const menus = listed.filter((time) => isMenu(time, draft.products)), times = listed.filter((time) => !menus.includes(time));
  const usual = { ...draft, menuTimes: times };
  const full = all.length >= MAX_MENU_TIMES;
  useEffect(() => { if (open === null) setStarting(null); }, [open]);
  useEffect(() => { if ((open === "new" || open === NEW_MENU) && full) onClose(); }, [open, full]);

  // A row that is open is what the page's tour explains; else the page itself.
  const closed = openId === null;
  const heading = <h1 className="text-xl font-semibold tracking-tight">{say(locale, "Menu times", "أوقات القائمة")}</h1>;
  const tier = lockedTier(plan, "menuTimes");
  if (plan === undefined || tier !== null) return <div data-testid="menu-times" className="grid gap-3">{heading}
    {tier !== null ? <FeatureLock feature="menuTimes" tier={tier} locale={locale} /> : <p className="text-sm text-muted-foreground">{say(locale, "Loading…", "جارٍ التحميل…")}</p>}
  </div>;
  const editTier = lockedTier(plan, "menuTimesEdit");
  const readOnly = editTier !== null;

  const today = cafeDate(timeZone);
  const views = viewsOf(times, today);
  const view = views.find((one) => one.key === chosen) ?? todaysView(views, today);
  const week = openWeek(hours, view.from && view.from > today ? view.from : view.key === "normal" ? undefined : today);
  const running = times.filter((time) => runsIn(time, view, today));
  const stopped = stoppedIn(times, view, today);
  const axis = axisOf(week, running.flatMap(stretches));
  const sectionName = (category: CatalogCategory, said: Locale = locale) => category.title[said] || category.title.en || category.title.ar;

  const warnings = new Map(times.flatMap((time): Array<[string, Outside]> => {
    if (time.to && time.to < today) return [];
    const its = openWeek(hours, time.from || time.to ? (time.from && time.from > today ? time.from : today) : undefined);
    const found = its && outsideHours(time, its);
    return found ? [[time.id, found]] : [];
  }));
  const outsideWords: Record<Outside["kind"], string> = {
    before: say(locale, "Starts before you open", "يبدأ قبل أن تفتح"), after: say(locale, "Ends after you close", "ينتهي بعد أن تغلق"),
    during: say(locale, "Runs while you are closed", "يستمر وأنت مغلق"), outside: say(locale, "Outside your opening hours", "خارج مواعيد العمل"),
  };
  const firstOutside = times.find((time) => warnings.has(time.id));
  const empty = firstGap(usual, [view, ...views.filter((one) => one !== view)], hours, today);
  const gapHere = empty && empty.view.key === view.key ? empty : null;

  const served = (time: MenuTime) => draft.products.filter((product) => product.times?.includes(time.id)).length;
  const rows = view.key === "normal" ? times : [...times].sort((a, b) => Number(!(a.to || a.from) || !runsIn(a, view, today)) - Number(!(b.to || b.from) || !runsIn(b, view, today)));
  const allDay = draft.categories.filter((category) => !category.times?.length || category.times.includes(USUAL));
  const editingTime = times.find((time) => time.id === open) ?? null, editingMenu = menus.find((time) => time.id === open) ?? null;
  const deletingTime = listed.find((time) => time.id === deleting) ?? null;
  const opens = dayStart(hours), cafe = cafeNow(all, { today, opens, timeZone }, new Date());
  const over = menus.filter((time) => isOver(time, cafe.date)), coming = menus.filter((time) => !over.includes(time));

  function tick(time: MenuTime, categoryId: string) {
    const next = toggleSection(draft, categoryId, time.id);
    const category = next.categories.find((one) => one.id === categoryId)!;
    const now = (said: Locale) => {
      const names = times.filter((one) => category.times?.includes(one.id)).map((one) => timeName(one, said));
      return `${sectionName(category, said)}: ${names.length ? andWords(names, said) : say(said, "all day", "طوال اليوم")}`;
    };
    apply((current) => toggleSection(current, categoryId, time.id), { en: now("en"), ar: now("ar") });
  }

  const catalog = asMenu(draft);
  const back = (time: MenuTime, skip: MenuTime) => apply((current) => bringBack(current, skip.id, time.id), { en: `${timeName(time, "en")} is back`, ar: `عادت ${timeName(time, "ar")}` });
  const menuRow = (time: MenuTime) => {
    const next = all.length < MAX_MENU_TIMES ? nextDates(all, time, cafe) : null;
    return <MenuRow key={time.id} marked={closed && (!coming.length || !over.includes(time))} locale={locale} time={time} items={catalog.products.filter((product) => product.visible && onMenu(catalog, product, time.id)).length} over={over.includes(time)}
      open={openId === time.id} readOnly={readOnly} skips={skipsOf(all, time.id, cafe.date)} next={next} onToggle={() => setOpenId(openId === time.id ? null : time.id)} onEdit={() => onOpen(time.id)}
      onSkip={() => apply((current) => skipNext(current, time, cafe) ?? current, { en: `${timeName(time, "en")} left out ${spanWords(next!, "en")}`, ar: `توقفت ${timeName(time, "ar")} ${spanWords(next!, "ar")}` })}
      onBack={(skip) => back(time, skip)} onEnd={() => apply((current) => endMenu(current, time, cafe), { en: `${timeName(time, "en")} ended`, ar: `انتهت ${timeName(time, "ar")}` })} onDelete={() => setDeleting(time.id)} />;
  };
  const menuGroup = (title: string, group: readonly MenuTime[]) => group.length > 0 && <section aria-label={title} className="grid gap-1 border-b"><h2 className="text-sm font-semibold">{title}</h2>{group.map(menuRow)}</section>;
  const saveMenu = (time: MenuTime, form: MenuForm) => { setOpenId(null); apply((current) => savedMenu(current, time, form, today), saved(time)); };
  const sheet = { businessId, pageId, locale, pageLanguage, draft, today, opens, typed, onDirty, onClose, onSave: saveMenu };
  // Back closed a new special menu with something typed: it opens again as it was.
  const kept = typed.current && "menu" in typed.current && typed.current.id === null;

  return <div data-testid="menu-times" className="grid grid-cols-[minmax(0,1fr)] gap-3">
    {heading}
    {readOnly && (lockedByPro(plan, "menuTimesEdit") ? <ProLock feature="menuTimes" locale={locale} /> : <FeatureLock feature="menuTimesEdit" tier={editTier} locale={locale} />)}
    <WhatRuns locale={locale} times={all} date={cafe.date} on={closed} />
    {empty && <Warning on={closed} testid="empty-hours" title={empty.title(locale)} body={empty.body(locale)} />}
    {firstOutside && (() => {
      const found = warnings.get(firstOutside.id)!;
      const name = timeName(firstOutside, locale);
      const fix = say(locale, "Change this time or your opening hours.", "غيّر هذا الوقت أو مواعيد العمل.");
      const at = found.at === undefined ? "" : found.kind === "before" ? say(locale, `You open at ${clockWords(found.at, "en")}. `, `تفتح في ${clockWords(found.at, "ar")}. `)
        : say(locale, `You close at ${clockWords(found.at, "en")}. `, `تغلق في ${clockWords(found.at, "ar")}. `);
      const title = found.kind === "before" ? say(locale, `${name} starts before you open`, `${name} يبدأ قبل أن تفتح`)
        : found.kind === "after" ? say(locale, `${name} ends after you close`, `${name} ينتهي بعد أن تغلق`)
          : found.kind === "during" ? say(locale, `${name} runs while you are closed`, `${name} يستمر وأنت مغلق`)
            : say(locale, `${name} is outside your opening hours`, `${name} خارج مواعيد العمل`);
      return <Warning on={closed} testid="outside-hours" title={title} body={`${at}${fix}`} />;
    })()}
    {views.length > 1 && <div role="group" aria-label={say(locale, "Which days", "أي أيام")} className="flex gap-1 overflow-x-auto rounded-xl bg-muted p-1">
      {views.map((one) => <button key={one.key} type="button" data-view={one.key} aria-pressed={one.key === view.key} onClick={() => setChosen(one.key)}
        className={cn("min-h-11 flex-1 rounded-lg px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50", one.key === view.key && "bg-foreground text-background")}>
        {one.key === "normal" ? say(locale, "Normal days", "الأيام العادية") : datesWords(one.from, one.to, locale)}</button>)}
    </div>}
    {week && <p data-testid="open-line" className="text-sm text-muted-foreground">{openWords(week, locale)}</p>}
    {running.length > 0 && <div data-help={closed ? "tour.times.bar" : undefined}><DayBar locale={locale} axis={axis} closed={week ? closedOn(week, axis) : []}
      gaps={gapHere ? merge(gapHere.ranges.flatMap((range) => onAxis(range, axis))) : []}
      label={`${say(locale, "The day", "اليوم")}: ${running.map((time) => `${timeName(time, locale)} ${stopped.has(time.id) ? say(locale, "paused", "متوقف") : hoursWords(time, locale)}`).join(say(locale, "; ", "؛ "))}`}
      rows={running.map((time) => ({ id: time.id, name: timeName(time, locale), pieces: stretches(time).flatMap((range) => onAxis(range, axis)), paused: stopped.has(time.id),
        dim: Boolean(openId && openId !== time.id && running.some((one) => one.id === openId)) }))} /></div>}
    {!listed.length && <p data-help="tour.times.empty" className="py-2 text-sm text-muted-foreground">{say(locale, "No menu times yet. Everything is served all day.", "لا توجد أوقات بعد. كل شيء يُقدَّم طوال اليوم.")}</p>}
    {times.length > 0 && <div className="border-b">
      {rows.map((time) => <Fragment key={time.id}><TimeRow marked={closed} locale={locale} time={time} categories={draft.categories} items={served(time)} readOnly={readOnly}
        paused={views.filter((one) => one.key !== "normal" && runsIn(time, one, today) && stoppedIn(times, one, today).has(time.id))
          .map((one) => say(locale, `Paused ${datesWords(one.from, one.to, "en")}`, `متوقف ${datesWords(one.from, one.to, "ar")}`))}
        warning={warnings.has(time.id) ? outsideWords[warnings.get(time.id)!.kind] : ""}
        open={openId === time.id} onToggle={() => setOpenId(openId === time.id ? null : time.id)}
        onChange={(next) => apply((current) => withTime(current, next), saved(next))}
        onSection={(categoryId) => tick(time, categoryId)} onEdit={() => onOpen(time.id)} onDelete={() => setDeleting(time.id)} />
        <SkipLines locale={locale} skips={skipsOf(all, time.id, cafe.date)} onBack={readOnly ? undefined : (skip) => back(time, skip)} /></Fragment>)}
    </div>}
    {menuGroup(say(locale, "Special menus", "قوائم خاصة"), coming)}
    {menuGroup(say(locale, "Ended", "انتهت"), over)}
    {readOnly && listed.length > 0 && allDay.length > 0 && <p data-testid="all-day" className="break-words text-sm text-muted-foreground">
      {say(locale, "All day", "طوال اليوم")}: {listWords(allDay.map((category) => sectionName(category)), locale)}</p>}
    {full && !readOnly && <p className="text-sm text-muted-foreground">{say(locale, `A menu holds up to ${MAX_MENU_TIMES} times.`, `تتسع القائمة لعدد ${MAX_MENU_TIMES} وقتًا على الأكثر.`)}</p>}
    {!readOnly && open === "new" && !full && <TimeSheet locale={locale} pageLanguage={pageLanguage} today={today} times={listed} time={null} typed={typed} onDirty={onDirty} onClose={onClose}
      onSave={(time) => { setOpenId(null); apply((current) => withTime(current, time), saved(time)); }} />}
    {!readOnly && open === NEW_MENU && !full && (starting || kept ? <MenuSheet {...sheet} time={null} first={newMenu(starting ?? "dates", today)} /> : <MenuStarts locale={locale} onStart={setStarting} onClose={onClose} />)}
    {!readOnly && editingMenu && <MenuSheet key={editingMenu.id} {...sheet} time={editingMenu} again={over.includes(editingMenu)} first={over.includes(editingMenu) ? menuAgain(draft, editingMenu, today) : menuForm(draft, editingMenu)} />}
    {!readOnly && editingTime && <TimeSheet key={editingTime.id} locale={locale} pageLanguage={pageLanguage} today={today} times={listed} time={editingTime} typed={typed} onDirty={onDirty} onClose={onClose}
      onSave={(time) => apply((current) => withTime(current, time), saved(time))} />}
    {!readOnly && deletingTime && <DeleteTime locale={locale} time={deletingTime} others={listed.filter((time) => time.id !== deletingTime.id && !over.includes(time))} {...onlyAt(draft, deletingTime.id)}
      onClose={() => setDeleting(null)}
      onDelete={(becomes) => {
        setDeleting(null); setOpenId(null);
        apply((current) => removeTime(current, deletingTime.id, becomes), { en: `${timeName(deletingTime, "en")} deleted`, ar: `تم حذف ${timeName(deletingTime, "ar")}` });
      }} />}
  </div>;
}

function Warning({ on, testid, title, body }: { /** Its tour part. */ on: boolean; testid: string; title: string; body: string }) {
  return <div role="status" data-testid={testid} data-help={on ? "tour.times.warning" : undefined} className="flex gap-3 rounded-lg bg-muted p-3 text-sm">
    <TriangleAlert aria-hidden="true" className="size-5 shrink-0 text-destructive" />
    <div className="grid min-w-0 gap-0.5 break-words"><p className="font-semibold">{title}</p><p className="text-muted-foreground">{body}</p></div>
  </div>;
}

/** "Open 8:00 AM to 1:00 AM", or the earliest opening and latest closing when the days differ. */
function openWords(week: Week, locale: Locale): string {
  const open = week.filter((day) => day.length);
  if (!open.length) return say(locale, "Closed on these days", "مغلق في هذه الأيام");
  if (open.every((day) => JSON.stringify(day) === JSON.stringify(open[0]))) {
    return say(locale, `Open ${listWords(open[0]!.map(([from, to]) => rangeWords(from, to, "en")), "en")}`,
      `مفتوح ${listWords(open[0]!.map(([from, to]) => rangeWords(from, to, "ar")), "ar")}`);
  }
  const from = Math.min(...open.map((day) => day[0]![0])), to = Math.max(...open.map((day) => day[day.length - 1]![1]));
  return say(locale, `Opening hours differ by day, ${rangeWords(from, to, "en")} at the widest`, `مواعيد العمل تختلف حسب اليوم، وأوسعها ${rangeWords(from, to, "ar")}`);
}

/** The first open stretch with nothing to order, looked for in the view on screen first, then the others. */
function firstGap(draft: CatalogDraft, views: readonly View[], hours: HoursContent, today: string) {
  for (const view of views) {
    const week = openWeek(hours, view.key === "normal" ? undefined : view.from && view.from > today ? view.from : today);
    if (!week) continue;
    const gaps = emptyHours(draft, view, week, today);
    if (!gaps.length) continue;
    const order = (day: number) => WEEK.indexOf(day as (typeof WEEK)[number]);
    const [first] = gaps.sort((a, b) => order(a.day) - order(b.day) || a.from - b.from);
    const { from, to } = first!;
    const days = gaps.filter((gap) => gap.from === from && gap.to === to).map((gap) => gap.day);
    const some = days.length < week.filter((day) => day.length).length;
    const every = draft.categories.every((category) => category.times?.length);
    return { view, ranges: gaps.map((gap): [number, number] => [gap.from, gap.to]),
      title: (locale: Locale) => {
        const extra = [some ? say(locale, ` on ${listWords(days.map((day) => dayName(day, "en")), "en")}`, ` يوم ${listWords(days.map((day) => dayName(day, "ar")), "ar")}`) : "",
          view.key === "normal" ? "" : ` (${datesWords(view.from, view.to, locale)})`].join("");
        return say(locale, `Nothing can be ordered from ${clockWords(from, "en")} to ${clockWords(to, "en")}`, `لا يمكن طلب أي شيء من ${clockWords(from, "ar")} إلى ${clockWords(to, "ar")}`) + extra;
      },
      body: (locale: Locale) => {
        const hour = to - from === 60;
        return every ? say(locale, `Every section has a time, and none covers this ${hour ? "hour" : "time"}.`, `كل الأقسام لها أوقات، ولا يغطي أي منها ${hour ? "هذه الساعة" : "هذا الوقت"}.`)
          : say(locale, `Every item has a time, and none covers this ${hour ? "hour" : "time"}.`, `كل المنتجات لها أوقات، ولا يغطي أي منها ${hour ? "هذه الساعة" : "هذا الوقت"}.`);
      } };
  }
  return null;
}
