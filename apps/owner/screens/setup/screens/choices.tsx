// The "choices" screen of the new setup (piece I of docs/specs/ui-refactor/ONBOARDING.md): "What can guests choose?".
// One section at a time: the groups its items have from the menu, the menu's extras, suggestions and the owner's own.
// A tick puts a group on items and saves; the owner types every extra price. The group's window is the Products screen's.
// Excludes the rules (menu-choices.ts, choice-ideas.ts), remembering (use-choice-ideas.ts) and the saving (use-menu.ts).
import { useRef, useState } from "react";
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
import { GroupCard, SectionTabs, WhichSheet } from "./choice-parts";
import {
  cardsFor, choiceSections, editGroup, itemsOf, labelOf, looseExtras, sameName, setExtra, setItems, tick, untick,
  type ChoiceCard,
} from "./menu-choices";
import { other, say, type Lang } from "./menu-model";
import { AddButton } from "./menu-sheets";
import { SetupRow } from "./setup-row";
import { useChoiceIdeas } from "./use-choice-ideas";
import { useMenu } from "./use-menu";

type Window = { kind: "edit"; card: ChoiceCard } | { kind: "add" } | { kind: "which" } | null;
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
  const { locale, ctx, model, businessId, pageId, aiAvailable, go } = useSetup();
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

  const sections = menu ? choiceSections(menu) : [];
  const current = sections.find((entry) => entry.section.id === chosen) ?? sections[0];
  const anyTicked = Boolean(menu) && sections.some((entry) => cardsFor(menu!, entry.section.id, {}).length > 0);

  useStepFrame({
    ...(anyTicked ? { primary: t("Add the ticked ones", "أضف المختارة") } : {}),
    disabled: !menu || menuState.arriving,
    hint: hint || menuState.problem,
    onPrimary: async () => {
      if (root.current?.querySelector('[data-extra][aria-invalid="true"]')) { setHint(t("Type prices such as 15 or 12.50.", "اكتب أسعارًا مثل 15 أو 12.50.")); return false; }
      if (await menuState.flush()) return true;
      setHint(t("Your menu is not saved yet. Press again.", "لم تُحفظ قائمتك بعد. اضغط مرة أخرى."));
      return false;
    },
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
  const extras = looseExtras(menu, addOns, Object.values(ideas.marks.off).flat(), Object.values(ideas.marks.gone).flat());
  const shelf = ideas.marks.off[id] ?? [];
  const without = ideas.marks.without[id] ?? [];
  const cards = cardsFor(menu, id, { extras, ideas: ideas.ideasFor(id), shelf, gone: ideas.marks.gone[id] ?? [] });
  const placedOn = itemsOf(items, cards, without);
  const shelfFor = (card: ChoiceCard) => shelf.find((entry) => entry.origin === card.origin && entry.slug === card.slug);
  const unshelve = (card: ChoiceCard) => ideas.mark((now) => ({ ...now, off: { ...now.off, [id]: (now.off[id] ?? []).filter((entry) => !(entry.origin === card.origin && entry.slug === card.slug)) } }));
  const remove = (card: ChoiceCard) => ideas.mark((now) => ({ ...now, gone: { ...now.gone, [id]: [...(now.gone[id] ?? []), card.key] } }));

  /** Shown at once and saved. A step gives the same result when made again on a newer menu. */
  function apply(step: Step) {
    setHint("");
    void menuState.change(step);
  }

  function add(card: Pick<ChoiceCard, "origin" | "slug" | "group" | "only">, had: ReturnType<typeof shelfFor>, then?: Step) {
    setFull(tick(menu!, id, card, without, had).full);
    apply((draft) => { const next = tick(draft, id, card, without, had).draft; return then ? then(next) : next; });
  }
  function tickCard(card: ChoiceCard, then?: Step) {
    const had = shelfFor(card);
    unshelve(card);
    add(card, had, then);
  }
  function toggle(card: ChoiceCard) {
    if (!card.on) { tickCard(card); return; }
    setFull(0);
    const { shelf: taken } = untick(menu!, id, card);
    ideas.mark((now) => ({ ...now, off: { ...now.off, [id]: [...(now.off[id] ?? []).filter((entry) => !(entry.origin === card.origin && entry.slug === card.slug)), taken] } }));
    apply((draft) => untick(draft, id, card).draft);
  }
  function extra(card: ChoiceCard, choice: OptionChoice, minor: number | null) {
    const set: Step = (draft) => setExtra(draft, id, card.group.title, choice, minor);
    // a price typed in a group not ticked yet means it is wanted
    if (card.on) apply(set); else tickCard(card, set);
  }

  /** The groups the group window sees: what a section's item would carry. */
  const windowOptions = (card?: ChoiceCard) => [...cards.filter((each) => each.on && each.key !== card?.key && !(card?.only && sameName(each.group.title, card.group.title))).map((each) => each.group), ...(card ? [card.group] : [])];

  function edited(card: ChoiceCard, next: CatalogOption[]) {
    const saved = next.find((group) => group.id === card.group.id);
    if (!saved) {
      // removed in the window: off the items, and not offered again
      remove(card);
      unshelve(card);
      if (card.on) apply((draft) => untick(draft, id, card).draft);
      return;
    }
    const after = bothNames(saved);
    const edit: Step = (draft) => editGroup(draft, id, card.group, after);
    // one for certain dishes is joined to their own group, so what the window holds is ticked as it is
    if (card.on) apply(edit); else if (card.only) tickCard({ ...card, group: after }); else tickCard(card, edit);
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
    add({ origin: "own", slug: crypto.randomUUID().slice(0, 8), group: bothNames(group) }, undefined);
  }

  const tagOf = (card: ChoiceCard) => {
    const word = card.origin === "suggested" ? t("Suggested", "مقترح") : card.origin === "own" ? t("Yours", "من عندك") : t("From your menu", "من قائمتك");
    if (card.only) return `${word} · ${named(items.filter((item) => card.only!.includes(item.id)))}`;
    const some = card.origin === "menu" && card.on && card.holders.length < items.length;
    return some ? `${word} · ${t(`${card.holders.length} of ${items.length}`, `${card.holders.length} من ${items.length}`)}` : word;
  };
  const left = items.filter((item) => !placedOn.includes(item.id));
  const named = (list: CatalogProduct[]) => `${list.slice(0, 2).map((item) => say(item.title, locale)).join(t(", ", "، "))}${list.length > 2 ? t(` and ${list.length - 2} more`, ` و${list.length - 2} غيرها`) : ""}`;
  const currency = currencyLabel(pageCurrency(model), locale);
  const flow = { businessId, pageId, locale, pageLanguage: language, currency, itemId: "", itemName: sectionName, products: menu.products, onClose: () => setOpen(null) };

  return (
    <div ref={root} className="grid gap-3" data-section={id}>
      {heading}
      <SectionTabs label={t("Sections", "الأقسام")} chosen={id} onChoose={(next) => { setFull(0); setHint(""); setChosen(next); }}
        list={sections.map((entry) => ({ id: entry.section.id, name: say(entry.section.title, locale) }))} />

      {cards.length > 0 && (
        <ul className="grid gap-2">
          {cards.map((card) => (
            <GroupCard key={`${id}:${card.key}`} locale={locale} card={card} tag={tagOf(card)} products={menu.products}
              onToggle={() => toggle(card)} onEdit={() => setOpen({ kind: "edit", card })} onExtra={(choice, minor) => extra(card, choice, minor)} />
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
        {cards.some((card) => card.origin !== "menu") && (
          <SetupRow icon={ListChecks} testId="which" onPress={() => setOpen({ kind: "which" })}
            title={t(`Goes on ${placedOn.length} of ${enCount(items.length, "item")}`, `تُضاف إلى ${placedOn.length} من ${arCount(items.length, ["صنف واحد", "صنفين", "أصناف", "صنفًا"])}`)}
            sub={left.length ? t(`Not on ${named(left)}`, `ليس على ${named(left)}`) : t(`Every item in ${sectionName}`, `كل أصناف «${sectionName}»`)} />
        )}
      </div>
      <AddButton testId="choice" label={t("Add your own choice", "أضف اختيارًا من عندك")} onPress={() => setOpen({ kind: "add" })} />

      {open?.kind === "edit" && <OptionFlow key={open.card.key} {...flow} options={windowOptions(open.card)} groupId={open.card.group.id} onChange={(next) => edited(open.card, next)} />}
      {open?.kind === "add" && <OptionFlow {...flow} options={windowOptions()} onChange={(next) => added(windowOptions(), next)} />}
      {open?.kind === "which" && (
        <WhichSheet ctx={ctx} section={sectionName} items={items} chosen={placedOn} printed={cards.some((card) => card.origin === "menu" && card.on)}
          onClose={() => setOpen(null)}
          onDone={(picked) => {
            ideas.mark((now) => ({ ...now, without: { ...now.without, [id]: items.map((item) => item.id).filter((item) => !picked.includes(item)) } }));
            setFull(setItems(menu, id, cards, picked).full);
            apply((draft) => setItems(draft, id, cards, picked).draft);
          }} />
      )}
    </div>
  );
}
