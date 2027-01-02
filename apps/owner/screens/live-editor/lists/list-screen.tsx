// Owns the screen of one list on the page (Services, Reviews, Locations, Questions; design in
// docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md): that part of the guest page on top, one row per card and "Add"; a pressed
// row opens its card in place under the picture, where it can be moved and removed.
// Excludes saving the cards (use-list.ts), their fields (../editors/), the picture (../picture/) and the Publish bar.
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { UNSAFE_NavigationContext } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { TourButton } from "@/apps/owner/ui";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { hearHistoryFirst } from "../../../history-first";
import { guardLeaving } from "../../../leave-guard";
import { pick } from "../copy";
import { clearDone, followDone } from "../editors/done-result";
import { stopAtInvalid } from "../editors/editor-footer";
import { imageUrl, type EditorContext } from "../editors/photo-picker";
import { SectionEditor } from "../editors/section-editor";
import type { CardPart } from "../editors/types";
import { subscribeUploads, uploadsInFlight } from "../fresh-uploads";
import { LeaveQuestion, useCloseWarning } from "../leave-ask";
import { PagePicture } from "../picture/page-picture";
import { LanguageSwitch, languagesShown, pageIn } from "../translations/language-view";
import { translatedText, withTranslation, type PageLanguage } from "../translations/translation-fields";
import type { ProfileModel } from "../profile-model";
import { CardLanguageFields, HiddenCardNote } from "./card-language";
import { itemsOf, LIST_CUTS, LIST_WORDS, rowOf, standIn, type ListView } from "./list-kinds";
import { showCard } from "./list-picture";
import { putItem, useList } from "./use-list";

export type ListScreenProps = {
  section: ListView;
  ctx: EditorContext;
  model: ProfileModel;
  update: (change: (model: ProfileModel) => ProfileModel) => Promise<boolean>;
  onSaved: () => void;
  onBack: () => void;
  /** The card open on arrival, when the owner pressed it on the page. */
  start?: number | "new" | undefined;
  pageUnsaved?: (() => boolean) | undefined;
  /** The bar's Publish button is there, so it is the one main button and "Add" is the quieter one. */
  publishShown: boolean;
  /** A save failed or clashed: the bar says so, even while a card is open. */
  troubled: boolean;
  bar: (saved: { onUndo?: (() => void) | undefined; savedText?: string | undefined; extra?: ReactNode; problemOnly?: boolean }) => ReactNode;
};

const typingIn = (element: Element | null) => Boolean(element?.matches("textarea, input:not([type=checkbox]):not([type=radio]):not([type=file])"));

export function ListScreen({ section, ctx, model, update, onSaved, onBack, start, publishShown, troubled, bar, pageUnsaved }: ListScreenProps) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const words = LIST_WORDS[section];
  const items = itemsOf(model, section);
  const list = useList({ section, model, update, onSaved, locale, start, pageUnsaved });
  const { card } = list;
  // The back of the service card or its button, opened from the card.
  const [part, setPart] = useState<CardPart>(null);
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  // The language the open card is written in: a saved card starts in the one guests see first, a new one in the page's
  // own, which is the one it cannot be saved without.
  const languages = languagesShown(model);
  const [picked, setPicked] = useState<{ index: number; language: PageLanguage } | null>(null);
  const openedIn = useRef<{ index: number; language: PageLanguage } | null>(null);
  if (!card) openedIn.current = null;
  else if (openedIn.current?.index !== card.index) openedIn.current = { index: card.index, language: card.isNew ? model.language : languages[0]! };
  const wanted = picked && picked.index === card?.index ? picked.language : openedIn.current?.language;
  const language = wanted && languages.includes(wanted) ? wanted : model.language;
  const foreign = language !== model.language;
  useEffect(() => { if (!card) setPicked(null); }, [!card]);
  const uploading = useSyncExternalStore(subscribeUploads, uploadsInFlight, () => 0) > 0;
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const listAt = useRef(0);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [card?.visit, part]);
  useEffect(() => { if (!card) setPart(null); else clearDone(); }, [card?.visit, !card]);
  // An opened card starts at the top; closing it returns to where the list was.
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollTop = card ? 0 : listAt.current; }, [!card, part]);

  // Saves shortly after a press or a box left, once React holds what was typed.
  const soon = useRef<number | undefined>(undefined);
  const flushRef = useRef(list.flush);
  flushRef.current = list.flush;
  const saveSoon = () => { window.clearTimeout(soon.current); soon.current = window.setTimeout(() => void flushRef.current(), 0); };
  useEffect(() => () => window.clearTimeout(soon.current), []);
  // A change made by a press (a star, a choice, a photo that finished uploading) is saved at once; typing waits for the box.
  useEffect(() => { if (card && !typingIn(document.activeElement)) saveSoon(); }, [card?.item]);

  /** Something typed that cannot be saved as it is: leaving the card would lose it. */
  const wouldLose = () => Boolean(card) && ((list.unsaved() && Boolean(list.problem)) || Boolean(root.current?.querySelector('[aria-invalid="true"]')));
  const losing = useRef(wouldLose);
  losing.current = wouldLose;
  const navigator = useContext(UNSAFE_NavigationContext)?.navigator;
  useEffect(() => navigator && guardLeaving({ navigator, win: window, hearHistory: hearHistoryFirst,
    unsaved: () => losing.current(), ask: (go) => setAsking(() => go) }), [navigator]);
  useCloseWarning(() => list.unsaved() || uploadsInFlight() > 0);

  const open = (index: number | "new") => { listAt.current = scroller.current?.scrollTop ?? 0; setPart(null); list.show(index); };
  function back() {
    if (!card) return onBack();
    if (part) { setPart(null); saveSoon(); return; }
    if (wouldLose()) { setAsking(() => () => list.close()); return; }
    void list.flush();
    list.close();
  }
  async function done() {
    if (stopAtInvalid(root.current)) { followDone(Promise.resolve(false)); return; }
    if (part) { setPart(null); saveSoon(); return; }
    const answer = list.flush();
    followDone(answer);
    setBusy(true);
    const saved = await answer;
    setBusy(false);
    if (saved) list.close();
  }

  // What was typed in a saved card cannot be saved as it is, the other boxes' words included.
  const blocked = Boolean(card && !card.isNew && list.problem && list.unsaved());

  // What the picture shows: the saved page, with the open card as it is being typed. A hidden part is drawn all the same.
  const hidden = (model.hiddenSections ?? []).includes(section);
  const drawn = useMemo(() => {
    const shown = card ? putItem(model, section, card.index, standIn(section, card.item, model.language)) : model;
    return hidden ? { ...shown, hiddenSections: shown.hiddenSections!.filter((id) => id !== section) } : shown;
  }, [model, section, hidden, card?.item, card?.index]);
  const examples = itemsOf(drawn, section).length === 0;
  // The open card's picture is the page in the language being written. A service with no name there yet is given a
  // stand-in, or the picture would not have the card at all; the other unnamed ones are left off, as guests get it.
  const two = Boolean(card) && languages.length > 1;
  const pictured = useMemo(() => {
    const at = card?.index ?? null;
    if (!two) return { model: drawn, index: at };
    if (section !== "services" || !foreign || at === null) return { model: pageIn(drawn, language), index: at };
    const name = { id: `services.${at}.title`, spot: ["services", at], field: "title", label: ["Name", "الاسم"] as [string, string] };
    const named = translatedText(drawn, name, language).trim() ? drawn : withTranslation(drawn, name, language, language === "ar" ? "الاسم" : "Name");
    const before = named.services.slice(0, at).filter((service) => (service as { i18n?: Partial<Record<PageLanguage, { title?: string }>> }).i18n?.[language]?.title?.trim()).length;
    return { model: pageIn(named, language), index: before };
  }, [drawn, two, foreign, language, section, card?.index]);
  const index = pictured.index;
  const turned = part !== null;
  const arrange = useCallback((doc: Document) => showCard(doc, { section, target: LIST_CUTS[section].target, index, turned }), [section, index, turned]);

  const addWords = <><Plus aria-hidden="true" />{t(words.add[0], words.add[1])}</>;
  const add = (quiet: boolean) => (
    <Button type="button" size="touch-lg" variant={quiet ? "secondary" : "default"} className="w-full text-base font-semibold" data-help="editor.add" onClick={() => open("new")}>{addWords}</Button>
  );
  const undoLine = list.last && (
    <div role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
      <span>{list.last.text}</span>
      <Button type="button" variant="link" className="min-h-11 px-1 font-semibold underline" onClick={() => void list.undo()}>{t("Undo", "تراجع")}</Button>
    </div>
  );
  const undone = list.undone && <p role="status" className="text-center text-sm text-muted-foreground">{t("Undone.", "تم التراجع.")}</p>;
  const action = "h-12 font-semibold";

  return (
    <div ref={root} className="flex h-full min-h-0 flex-col" data-testid={`page-list-${section}`} data-help="list.screen">
      <header className="flex shrink-0 items-center gap-1 px-3 pt-2">
        <Button type="button" variant="ghost" size="touch-icon" data-help={card ? "editor.close" : "part.back"} aria-label={t("Back", "رجوع")} disabled={Boolean(card) && uploading} onClick={back}>
          <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <h1 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-lg font-semibold tracking-tight outline-none">{t(...(card ? words.card : words.title))}</h1>
        {!card ? <TourButton sub="page-list" /> : part !== "back" && <TourButton sub="page-list-card" />}
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-[430px] grid-cols-1 gap-3 px-4 py-3">
          <PagePicture key={two ? language : "page"} businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={pictured.model} cut={LIST_CUTS[section]} testId="list-picture" help="list.picture"
            title={t(...words.picture)} examples={examples} arrange={arrange} maxHeight={card ? "28dvh" : "34dvh"} />
          {hidden && <p className="text-center text-sm text-muted-foreground">{t("Customers don't see this part: it is hidden.", "لا يرى العملاء هذا الجزء لأنه مخفي.")}</p>}
          {card ? (
            <div className="grid gap-4 border-t-2 border-foreground pt-3" data-help="editor.fields" onClick={saveSoon} onBlur={saveSoon}
              onKeyDown={(event) => { if (event.key === "Enter" && (event.target as Element).matches("input")) saveSoon(); }}>
              {two && !part && !uploading && <LanguageSwitch locale={locale} value={language} languages={languages}
                onChange={(next) => { saveSoon(); setPicked({ index: card.index, language: next }); }} />}
              {section === "services" && two && !foreign && !part && <HiddenCardNote locale={locale} model={putItem(model, section, card.index, card.item)} index={card.index} />}
              <div>
                {foreign && !part ? (
                  <CardLanguageFields key={`${card.visit}-${language}`} section={section} ctx={ctx} index={card.index} language={language}
                    model={putItem(model, section, card.index, card.item)} onChange={(next) => list.type(itemsOf(next, section)[card.index]!)} />
                ) : (
                  <SectionEditor key={card.visit} section={section} translate={false} ctx={ctx} index={card.index} model={putItem(model, section, card.index, card.item)}
                    onChange={(next) => list.type(itemsOf(next, section)[card.index]!)} part={part} onPart={(next) => { saveSoon(); setPart(next); }} />
                )}
              </div>
              {!part && !card.isNew && (
                <div className="grid grid-cols-3 gap-2">
                  <Button type="button" variant="secondary" data-help="tour.list.move" className={action} disabled={card.index === 0} onClick={() => list.move(-1)}>{t("Move up", "نقل لأعلى")}</Button>
                  <Button type="button" variant="secondary" className={action} disabled={card.index >= items.length - 1} onClick={() => list.move(1)}>{t("Move down", "نقل لأسفل")}</Button>
                  <Button type="button" variant="secondary" data-help="tour.list.remove" className={cn(action, "text-destructive")} disabled={uploading} onClick={list.remove}>{t("Remove", "حذف")}</Button>
                </div>
              )}
            </div>
          ) : (
            <>
              {items.length === 0 && (
                <p data-help="tour.list.examples" className="rounded-xl bg-muted px-3 py-2 text-center text-sm text-muted-foreground">
                  {t("These cards are examples. Add your own and they replace the examples.", "هذه البطاقات أمثلة. أضف بطاقاتك وستحل محل الأمثلة.")}
                </p>
              )}
              <ul className="grid grid-cols-1 divide-y border-t">
                {items.map((item, at) => {
                  const row = rowOf(model, section, item, locale);
                  return (
                    <li key={at} className="grid">
                      <button type="button" data-help="list.row" onClick={() => open(at)}
                        className="flex min-h-[4.75rem] w-full items-center gap-3 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted">
                        <span aria-hidden={!row.mark} className="grid size-14 shrink-0 place-content-center overflow-hidden rounded-xl bg-muted text-base font-bold">
                          {row.image ? <img src={imageUrl(ctx, row.image)} alt="" loading="lazy" className="size-14 object-cover" /> : <bdi>{row.mark}</bdi>}
                        </span>
                        <span className="grid min-w-0 flex-1">
                          <span dir="auto" className="truncate text-start font-semibold rtl:text-right">{row.title || t("Untitled", "بدون عنوان")}</span>
                          <span dir="auto" className="truncate text-start text-sm text-muted-foreground rtl:text-right">{row.line}</span>
                        </span>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {undone}
            </>
          )}
        </div>
      </div>
      {card ? (
        <div className="shrink-0 border-t bg-background px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto grid w-full max-w-[430px] gap-2">
            {/* A save that failed or clashed says so here; "Saved" would not be true beside it. */}
            {troubled && bar({ problemOnly: true })}
            {!troubled && !blocked && undoLine}
            {undone}
            {list.problem && <p role="alert" className={cn("text-center text-sm", card.isNew ? "text-muted-foreground" : "text-destructive")}>{blocked && `${t("Not saved yet.", "لم يُحفظ بعد.")} `}{list.problem}{foreign && ` ${model.language === "ar" ? t("It is under العربية.", "تجده تحت العربية.") : t("It is under English.", "تجده تحت English.")}`}</p>}
            {uploading && <p role="status" className="text-center text-sm text-muted-foreground">{t("Wait for the photo to finish uploading.", "انتظر حتى ينتهي رفع الصورة.")}</p>}
            <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-help="editor.done" disabled={Boolean(list.problem) || uploading || busy} aria-busy={busy} onClick={() => void done()}>
              {busy ? t("Saving…", "جارٍ الحفظ…") : t("Done", "تم")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {!publishShown && <div className="shrink-0 px-4 py-3"><div className="mx-auto w-full max-w-[430px]">{add(false)}</div></div>}
          {bar({
            ...(list.last ? { onUndo: () => void list.undo(), savedText: `${list.last.text} ${t("Customers don't see it yet.", "العملاء لا يرونه بعد.")}` } : {}),
            ...(publishShown ? { extra: add(true) } : {}),
          })}
        </>
      )}
      {asking && <LeaveQuestion locale={locale} onStay={() => setAsking(null)} onLeave={() => { const go = asking; setAsking(null); list.close(); go(); }} />}
    </div>
  );
}
