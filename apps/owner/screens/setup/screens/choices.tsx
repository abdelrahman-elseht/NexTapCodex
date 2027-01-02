// The "choices" screen of the new setup (piece I of docs/specs/ui-refactor/ONBOARDING.md): "What can guests choose?".
// One section at a time: the groups its items have from the menu, the menu's extras, suggestions and the owner's own.
// A tick puts a group on items and saves; the owner types every extra price. The group's window is the Products screen's.
// Excludes the rules (menu-choices.ts, choice-ideas.ts), remembering (use-choice-ideas.ts) and the saving (use-menu.ts).
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ListChecks, Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogDraft, CatalogOption, CatalogProduct, Localized, OptionChoice } from "@/apps/owner/screens/catalog/catalog-model";
import { isPricedChoice } from "@/apps/owner/screens/catalog/catalog-model";
import { OptionFlow } from "@/apps/owner/screens/catalog/option-flow";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { knownOtherLanguage } from "@/workers/phase1-foundation/src/onboarding/menu-dictionary";
import { useReading } from "../reading";
import { useSetup, useStepFrame } from "../step";
import { blanksIn, choiceKey, type Blank } from "./choice-checks";
import { FreeSheet, goodPrice, GroupCard, SectionTabs, WhichSheet } from "./choice-parts";
import {
  cardsFor, choiceSections, editGroup, extraOf, itemsOf, labelOf, looseExtras, putBack, sameName, setExtra, setItems, tick, untick,
  type ChoiceCard,
} from "./menu-choices";
import { readPrice } from "./menu-fields";
import { other, say, type Lang } from "./menu-model";
import { AddButton } from "./menu-sheets";
import { SetupRow } from "./setup-row";
import { useChoiceIdeas } from "./use-choice-ideas";
import { useTypedPrices } from "./use-choice-typed";
import { useMenu } from "./use-menu";

type Asked = Array<Blank & { sectionId: string; section: string }>;
type Window = { kind: "edit"; card: ChoiceCard } | { kind: "add" } | { kind: "which" } | { kind: "free"; list: Asked; then: () => void } | null;
type Step = (draft: CatalogDraft) => CatalogDraft;

/** A name typed in one language gets the other from the common names list, when it holds it. No request. */
function filled(text: Partial<Localized>): Partial<Localized> {
  const from: Lang | null = text.en && !text.ar ? "en" : text.ar && !text.en ? "ar" : null;
  const found = from ? knownOtherLanguage("choice", text[from]!, from) : undefined;
  return found ? { ...text, [other(from!)]: found } : text;
}
const bothNames = (group: CatalogOption): CatalogOption => ({
  ...group, title: filled(group.title),
  values: group.values.map((choice): OptionChoice => (typeof choice === "string" ? choice
    : isPricedChoice(choice) ? (choice.productId || typeof choice.label === "string" ? choice : { ...choice, label: filled(choice.label) }) : filled(choice))),
});

export default function Screen() {
  const { locale, ctx, model, businessId, pageId, aiAvailable, go, next, skip } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const menuState = useMenu();
  const { addOns } = useReading();
  const { menu, language } = menuState;
  const ideas = useChoiceIdeas({ businessId, pageId, menu: menuState.arriving ? null : menu, language, aiAvailable });
  const [chosen, setChosen] = useState("");
  const [open, setOpen] = useState<Window>(null);
  const [hint, setHint] = useState("");
  const [full, setFull] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  const prices = useTypedPrices(businessId, pageId);
  const [removed, setRemoved] = useState<{ sectionId: string; name: string; back: () => void } | null>(null);
  const [wanted, setWanted] = useState("");

  const sections = menu ? choiceSections(menu) : [];
  const current = sections.find((entry) => entry.section.id === chosen) ?? sections[0];
  const extras = menu ? looseExtras(menu, addOns, Object.values(ideas.marks.off).flat(), Object.values(ideas.marks.gone).flat())
    // choice names the common list knows are filled in; the group's name stays, so it never becomes another group's
    .map((entry) => ({ ...entry, group: { ...bothNames(entry.group), title: entry.group.title } })) : [];
  const cardsOf = (sectionId: string) => (menu ? cardsFor(menu, sectionId, { extras, ideas: ideas.ideasFor(sectionId), shelf: ideas.marks.off[sectionId] ?? [], gone: ideas.marks.gone[sectionId] ?? [] }) : []);
  const anyTicked = sections.some((entry) => cardsOf(entry.section.id).some((card) => card.on));

  /** The choices that would be free without the owner having said so. */
  const unasked = (): Asked => sections.flatMap((entry) => blanksIn(entry.section.id, cardsOf(entry.section.id), ideas.marks.free)
    .filter((blank) => !readPrice(prices.now.current[blank.key] ?? "")).map((blank) => ({ ...blank, sectionId: entry.section.id, section: say(entry.section.title, locale) })));
  const latest = useRef(unasked);
  latest.current = unasked;

  /** Saves what waits; says so when it cannot. */
  async function saved(): Promise<boolean> {
    if (await menuState.flush()) return true;
    setHint(t("Your menu is not saved yet. Press again.", "لم تُحفظ قائمتك بعد. اضغط مرة أخرى."));
    return false;
  }
  /** Stops a way onwards on a choice that would be free unasked; `then` is that way, taken once the owner keeps it free. */
  function asks(then: () => void): boolean {
    const list = latest.current();
    if (list.length) setOpen({ kind: "free", list, then });
    return list.length > 0;
  }
  /** The box still being typed in is left first, so what follows sees its price. */
  const leaveBox = () => flushSync(() => (document.activeElement as HTMLElement | null)?.blur());

  useStepFrame({
    ...(anyTicked ? { primary: t("Add the ticked ones", "أضف المختارة") } : {}),
    disabled: !menu || menuState.arriving,
    hint: hint || menuState.problem,
    onPrimary: async () => {
      leaveBox();
      const wrong = Object.entries(prices.now.current).find(([key, text]) => !goodPrice(text) && sections.some((entry) => key.startsWith(`${entry.section.id}|`)));
      if (wrong) { setChosen(wrong[0].split("|")[0]!); setHint(t("Type prices such as 15 or 12.50.", "اكتب أسعارًا مثل 15 أو 12.50.")); return false; }
      if (asks(() => void saved().then((done) => { if (done) next("choices"); }))) return false;
      return saved();
    },
    // skipping leaves the ticked groups on the items, so it asks the same
    onSkip: () => { leaveBox(); if (!asks(skip)) skip(); },
  });

  // What was typed and never saved (the page closed with the box open) goes into the menu once it is here.
  const resumed = useRef(false);
  const ready = Boolean(menu) && !menuState.arriving;
  useEffect(() => {
    if (!ready || resumed.current) return;
    resumed.current = true;
    for (const [key, text] of Object.entries(prices.now.current)) {
      const sectionId = key.split("|")[0]!;
      for (const card of cardsOf(sectionId)) {
        const choice = card.group.values.find((each) => choiceKey(sectionId, card.group.title, each) === key);
        if (choice) { commit(sectionId, card, choice, text); break; }
      }
    }
  }, [ready]);
  // "Add a price": the first box asked about takes the cursor.
  useEffect(() => {
    if (!wanted) return;
    const box = root.current?.querySelector<HTMLInputElement>(`[data-extra="${CSS.escape(wanted)}"]`);
    if (!box) return;
    setWanted("");
    box.scrollIntoView?.({ block: "center" });
    box.focus();
  });

  const heading = (
    <div className="grid gap-1">
      <h1 className="text-2xl font-semibold">{t("What can guests choose?", "ماذا يختار العميل؟")}</h1>
      <p className="text-sm text-muted-foreground">{t("Type the prices. We never guess them.", "اكتب الأسعار بنفسك، لا نخمّنها أبدًا.")}</p>
    </div>
  );

  if (!menu || menuState.arriving) {
    return (
      <div className="grid gap-3">
        {heading}
        {menuState.problem
          ? <Button type="button" variant="secondary" size="touch" onClick={menuState.retry}>{t("Try again", "حاول مرة أخرى")}</Button>
          : <LoadingState />}
      </div>
    );
  }
  if (!current) {
    return (
      <div className="grid gap-3">
        {heading}
        <p className="text-sm text-muted-foreground">{t("Your menu has no items yet.", "لا توجد أصناف في قائمتك بعد.")}</p>
        <Button type="button" variant="secondary" size="touch" data-add-menu onClick={() => go("sections")}>{t("Add your menu first", "أضف قائمتك أولًا")}</Button>
      </div>
    );
  }

  const { section, items } = current;
  const id = section.id;
  const sectionName = say(section.title, locale);
  const shelf = ideas.marks.off[id] ?? [];
  const without = ideas.marks.without[id] ?? [];
  const cards = cardsOf(id);
  const placedOn = itemsOf(items, cards, without);
  const shelfFor = (card: ChoiceCard) => shelf.find((entry) => entry.origin === card.origin && entry.slug === card.slug);
  const unshelve = (card: ChoiceCard) => ideas.mark((now) => ({ ...now, off: { ...now.off, [id]: (now.off[id] ?? []).filter((entry) => !(entry.origin === card.origin && entry.slug === card.slug)) } }));
  const remove = (card: ChoiceCard) => ideas.mark((now) => ({ ...now, gone: { ...now.gone, [id]: [...(now.gone[id] ?? []), card.key] } }));

  /** Shown at once and saved. A step gives the same result when made again on a newer menu. */
  function apply(step: Step) {
    setHint("");
    return menuState.change(step);
  }

  function add(sectionId: string, card: Pick<ChoiceCard, "origin" | "slug" | "group" | "only">, had: ReturnType<typeof shelfFor>, then?: Step) {
    const out = ideas.marks.without[sectionId] ?? [];
    setFull(tick(menu!, sectionId, card, out, had).full);
    return apply((draft) => { const next = tick(draft, sectionId, card, out, had).draft; return then ? then(next) : next; });
  }
  function tickCard(card: ChoiceCard, then?: Step, sectionId = id) {
    const had = (ideas.marks.off[sectionId] ?? []).find((entry) => entry.origin === card.origin && entry.slug === card.slug);
    ideas.mark((now) => ({ ...now, off: { ...now.off, [sectionId]: (now.off[sectionId] ?? []).filter((entry) => !(entry.origin === card.origin && entry.slug === card.slug)) } }));
    return add(sectionId, card, had, then);
  }
  function toggle(card: ChoiceCard) {
    if (!card.on) { void tickCard(card); return; }
    setFull(0);
    const { shelf: taken } = untick(menu!, id, card);
    ideas.mark((now) => ({ ...now, off: { ...now.off, [id]: [...(now.off[id] ?? []).filter((entry) => !(entry.origin === card.origin && entry.slug === card.slug)), taken] } }));
    void apply((draft) => untick(draft, id, card).draft);
  }
  /** A typed price, when its box is left. It is forgotten from this browser only once the menu has it. */
  function commit(sectionId: string, card: ChoiceCard, choice: OptionChoice, text: string) {
    const key = choiceKey(sectionId, card.group.title, choice);
    const minor = readPrice(text);
    if (!goodPrice(text) || minor === undefined) return;
    // a typed 0 says it is free; a price or an emptied box does not
    ideas.mark((now) => ({ ...now, free: [...now.free.filter((each) => each !== key), ...(minor === 0 ? [key] : [])] }));
    // nothing to change (a price that differs between items reads as 0, yet a typed 0 does change it)
    const same = (minor || 0) === (extraOf(choice) || 0) && !(minor === 0 && card.varies.includes(card.group.values.indexOf(choice)));
    if (same && (card.on || !text.trim())) { prices.forget(key, text); return; }
    const set: Step = (draft) => setExtra(draft, sectionId, card.group.title, choice, minor || null);
    // a price typed in a group not ticked yet means it is wanted
    void (card.on ? apply(set) : tickCard(card, set, sectionId)).then((saved) => { if (saved) prices.forget(key, text); });
  }

  /** The groups the group window sees: what a section's item would carry. */
  const windowOptions = (card?: ChoiceCard) => [...cards.filter((each) => each.on && each.key !== card?.key && !(card?.only && sameName(each.group.title, card.group.title))).map((each) => each.group), ...(card ? [card.group] : [])];

  function edited(card: ChoiceCard, next: CatalogOption[]) {
    const saved = next.find((group) => group.id === card.group.id);
    if (!saved) {
      // removed in the window: off the items and not offered again, until Undo
      const held = shelfFor(card);
      const taken = card.on ? untick(menu!, id, card).shelf : undefined;
      remove(card);
      unshelve(card);
      if (card.on) void apply((draft) => untick(draft, id, card).draft);
      setRemoved({ sectionId: id, name: say(card.group.title, locale), back: () => {
        ideas.mark((now) => ({ ...now, gone: { ...now.gone, [id]: (now.gone[id] ?? []).filter((key) => key !== card.key) },
          off: held ? { ...now.off, [id]: [...(now.off[id] ?? []), held] } : now.off }));
        if (taken) void apply((draft) => putBack(draft, taken));
      } });
      return;
    }
    const after = bothNames(saved);
    const edit: Step = (draft) => editGroup(draft, id, card.group, after);
    // one for certain dishes is joined to their own group, so what the window holds is ticked as it is
    if (card.on) void apply(edit); else if (card.only) void tickCard({ ...card, group: after }); else void tickCard(card, edit);
  }
  function added(before: CatalogOption[], next: CatalogOption[]) {
    const group = next.find((entry) => !before.some((each) => each.id === entry.id));
    if (!group) return;
    // the same name as a ticked group: its choices join that one, and nothing is doubled. A group not ticked is left out
    // of it: joining would bring its other choices along, free.
    const mine = cards.find((card) => card.on && sameName(card.group.title, group.title));
    if (mine) {
      const values = [...mine.group.values, ...group.values.filter((choice) => !mine.group.values.some((each) => sameName(labelOf(each), labelOf(choice))))];
      edited(mine, [{ ...mine.group, values }]);
      return;
    }
    void add(id, { origin: "own", slug: crypto.randomUUID().slice(0, 8), group: bothNames(group) }, undefined);
  }

  const tagOf = (card: ChoiceCard) => {
    const word = card.origin === "suggested" ? t("Suggested", "مقترح") : card.origin === "own" ? t("Yours", "من عندك") : t("From your menu", "من قائمتك");
    if (card.only) return `${word} · ${named(items.filter((item) => card.only!.includes(item.id)))}`;
    const some = card.on && card.holders.length < items.length;
    return some ? `${word} · ${t(`${card.holders.length} of ${items.length}`, `${card.holders.length} من ${items.length}`)}` : word;
  };
  const left = items.filter((item) => !placedOn.includes(item.id));
  const named = (list: CatalogProduct[]) => `${list.slice(0, 2).map((item) => say(item.title, locale)).join(t(", ", "، "))}${list.length > 2 ? t(` and ${list.length - 2} more`, ` و${list.length - 2} غيرها`) : ""}`;
  const currency = currencyLabel(pageCurrency(model), locale);
  const flow = { businessId, pageId, locale, pageLanguage: language, currency, itemId: "", itemName: sectionName, products: menu.products, onClose: () => setOpen(null) };

  return (
    <div ref={root} className="grid gap-3" data-section={id}>
      {heading}
      <div data-help="tour.setup.choices.tabs" className="min-w-0"><SectionTabs label={t("Sections", "الأقسام")} chosen={id} onChoose={(next) => { setFull(0); setHint(""); setChosen(next); }}
        list={sections.map((entry) => ({ id: entry.section.id, name: say(entry.section.title, locale) }))} /></div>

      {removed?.sectionId === id && (
        <div role="status" data-undo className="flex items-center justify-between gap-3 rounded-xl bg-muted py-1 ps-3 pe-1 text-sm">
          <span className="min-w-0 break-words">{t(`Removed “${removed.name}”.`, `حذفنا «${removed.name}».`)}</span>
          <Button type="button" variant="ghost" size="touch" className="shrink-0 font-semibold" onClick={() => { removed.back(); setRemoved(null); }}>{t("Undo", "تراجع")}</Button>
        </div>
      )}

      {cards.length > 0 && (
        <ul className="grid gap-2">
          {cards.map((card) => (
            <GroupCard key={`${id}:${card.key}`} locale={locale} sectionId={id} card={card} tag={tagOf(card)} products={menu.products} typed={prices.typed} free={ideas.marks.free}
              onToggle={() => toggle(card)} onEdit={() => setOpen({ kind: "edit", card })} onType={prices.type} onDone={(choice, text) => commit(id, card, choice, text)} />
          ))}
        </ul>
      )}
      {ideas.asking(id) && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />{t("Looking for ideas for this section…", "نبحث عن أفكار لهذا القسم…")}</p>
      )}
      {ideas.failed(id) && (
        <div role="status" className="grid gap-2 rounded-2xl border p-3 text-sm">
          {t("We could not get ideas for this section.", "لم نتمكن من جلب أفكار لهذا القسم.")}
          <Button type="button" variant="outline" size="touch" data-ideas-retry onClick={ideas.retry}>{t("Try again", "حاول مرة أخرى")}</Button>
        </div>
      )}
      {!cards.length && !ideas.asking(id) && !ideas.failed(id) && (
        <p className="text-sm text-muted-foreground" data-none>{t("No ideas for this section. Add your own, or move on.", "لا أفكار لهذا القسم. أضف من عندك، أو تابع.")}</p>
      )}
      {full > 0 && <p role="status" className="text-sm text-destructive">{t(`No room for this on ${enCount(full, "item")}: they have too many choices already.`, `لا مكان له في ${arCount(full, ["صنف واحد", "صنفين", "أصناف", "صنفًا"])}: فيها اختيارات كثيرة.`)}</p>}

      <div className="grid">
        {cards.some((card) => card.origin !== "menu" && !card.only) && (
          <SetupRow icon={ListChecks} testId="which" help="tour.setup.choices.which" onPress={() => setOpen({ kind: "which" })}
            title={t(`Goes on ${placedOn.length} of ${enCount(items.length, "item")}`, `تُضاف إلى ${placedOn.length} من ${arCount(items.length, ["صنف واحد", "صنفين", "أصناف", "صنفًا"])}`)}
            sub={left.length ? t(`Not on ${named(left)}`, `ليس على ${named(left)}`) : t(`Every item in ${sectionName}`, `كل أصناف «${sectionName}»`)} />
        )}
      </div>
      <AddButton testId="choice" help="tour.setup.choices.own" label={t("Add your own choice", "أضف اختيارًا من عندك")} onPress={() => setOpen({ kind: "add" })} />

      {open?.kind === "edit" && <OptionFlow key={open.card.key} {...flow} options={windowOptions(open.card)} groupId={open.card.group.id} onChange={(next) => edited(open.card, next)} />}
      {open?.kind === "add" && <OptionFlow {...flow} options={windowOptions()} onChange={(next) => added(windowOptions(), next)} />}
      {open?.kind === "which" && (
        <WhichSheet ctx={ctx} section={sectionName} items={items} chosen={placedOn} printed={cards.some((card) => card.origin === "menu" && card.on)}
          onClose={() => setOpen(null)}
          onDone={(picked) => {
            ideas.mark((now) => ({ ...now, without: { ...now.without, [id]: items.map((item) => item.id).filter((item) => !picked.includes(item)) } }));
            setFull(setItems(menu, id, cards, picked).full);
            void apply((draft) => setItems(draft, id, cards, picked).draft);
          }} />
      )}
      {open?.kind === "free" && (
        <FreeSheet locale={locale} list={open.list} onClose={() => setOpen(null)}
          onPrice={() => { setChosen(open.list[0]!.sectionId); setWanted(open.list[0]!.key); setOpen(null); }}
          onFree={() => {
            const keys = open.list.map((entry) => entry.key);
            ideas.mark((now) => ({ ...now, free: [...new Set([...now.free, ...keys])] }));
            setOpen(null);
            open.then();
          }} />
      )}
    </div>
  );
}
