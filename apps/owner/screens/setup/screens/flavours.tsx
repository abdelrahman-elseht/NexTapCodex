// The "flavours" screen of the new setup (piece G of docs/specs/ui-refactor/ONBOARDING.md): "One item, several flavours?".
// Items that are one dish in several flavours arrive joined, by the fixed rules and no model call; the owner unticks to keep
// them apart, edits a joined item, or joins items they pick. Excludes the rules (menu-flavours.ts), the saving
// (use-menu.ts) and the windows (flavour-sheets.tsx).
import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { GroupBox } from "@/apps/owner/screens/catalog/group-box";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import type { FlavourFamily } from "@/workers/phase1-foundation/src/onboarding/flavour-families";
import { useSetup, useStepFrame } from "../step";
import { JoinedSheet, PickSheet } from "./flavour-sheets";
import { priceWords, Tick } from "./menu-fields";
import { editJoined, flavourGroup, flavoursOf, join, joinAll, joinPicked, split, type Flavours } from "./menu-flavours";
import { say, sectionOf } from "./menu-model";
import { AddButton } from "./menu-sheets";
import { useMenu, type Menu } from "./use-menu";

/** A dish on this screen: joined into one item, or a family the owner keeps apart (shown as it would be joined). */
type Card = { key: string; item: CatalogProduct; family: FlavourFamily | null; lines: number; at: number };
type Window = { kind: "edit"; key: string } | { kind: "pick" } | null;

const stateOf = (draft: Flavours["draft"], marks: Menu["marks"]): Flavours => ({ draft, joined: marks.joined, apart: marks.apart });

function cardsOf(menu: Flavours["draft"], marks: Menu["marks"]): Card[] {
  const joined: Card[] = menu.products.flatMap((item, at) => (flavourGroup(item)
    ? [{ key: item.id, item, family: null, lines: marks.joined[item.id]?.length ?? flavoursOf(item).length, at }] : []));
  const apart: Card[] = marks.apart.flatMap((family) => {
    const key = family.members[0]!.id;
    const at = menu.products.findIndex((product) => product.id === key);
    const item = join(stateOf(menu, marks), family).draft.products.find((product) => product.id === key);
    // a family whose items were deleted elsewhere is no longer a question
    return item && flavourGroup(item) ? [{ key, item, family, lines: flavoursOf(item).length, at }] : [];
  });
  const section = (card: Card) => menu.categories.findIndex((entry) => entry.id === sectionOf(card.item));
  return [...joined, ...apart].sort((a, b) => section(a) - section(b) || a.at - b.at);
}

export default function Screen() {
  const { locale, model, businessId, pageId, go } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const menuState = useMenu();
  const { menu, marks, language } = menuState;
  const [open, setOpen] = useState<Window>(null);
  const [hint, setHint] = useState("");

  /** One step of the rules, shown and saved. It gives the same result when made again on a newer menu. */
  function apply(step: (state: Flavours) => Flavours) {
    setHint("");
    if (!menu) return;
    const next = step(stateOf(menu, marks));
    menuState.mark((now) => ({ ...now, joined: next.joined, apart: next.apart, seen: [...new Set([...now.seen, ...next.draft.products.map((product) => product.id)])] }));
    void menuState.change((draft) => step({ draft, joined: marks.joined, apart: marks.apart }).draft);
  }

  // Joined without a press, once the menu is here (and again when the reading of the photos adds to it).
  const joinedFor = useRef<number | null>(null);
  const count = menu && !menuState.arriving ? menu.products.length : null;
  useEffect(() => {
    if (!menu || count === null || joinedFor.current === count) return;
    const seen = new Set(marks.seen);
    const next = joinAll(stateOf(menu, marks), language, seen);
    joinedFor.current = next.draft.products.length;
    if (next.draft !== menu) apply((state) => joinAll(state, language, seen));
    else menuState.mark((now) => ({ ...now, apart: next.apart, seen: menu.products.map((product) => product.id) }));
  });

  const cards = menu ? cardsOf(menu, marks) : [];
  const ticked = cards.some((card) => !card.family);
  const empty = Boolean(menu) && !menu!.products.length && !menuState.arriving;

  useStepFrame({
    ...(ticked && !empty ? { primary: t("Keep the ticked ones joined", "أبقِ المختارة مدمجة") } : {}),
    disabled: !menu || menuState.arriving,
    hint: hint || menuState.problem,
    onPrimary: async () => {
      if (await menuState.flush()) return true;
      setHint(t("Your menu is not saved yet. Press again.", "لم تُحفظ قائمتك بعد. اضغط مرة أخرى."));
      return false;
    },
  });

  const heading = (
    <div className="grid gap-1">
      <h1 className="text-2xl font-semibold">{t("One item, several flavours?", "صنف واحد بعدة نكهات؟")}</h1>
      {cards.length > 0 && <p className="text-sm text-muted-foreground">{ticked ? t("Untick to keep them as separate items.", "أزل العلامة لتبقى أصنافًا منفصلة.") : t("Tick the ones that are one item.", "علّم ما هو صنف واحد.")}</p>}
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

  if (empty) {
    return (
      <div className="grid gap-3">
        {heading}
        <p className="text-sm text-muted-foreground">{t("Your menu has no items yet.", "لا توجد أصناف في قائمتك بعد.")}</p>
        <Button type="button" variant="secondary" size="touch" data-add-menu onClick={() => go("sections")}>{t("Add your menu first", "أضف قائمتك أولًا")}</Button>
      </div>
    );
  }

  const currency = currencyLabel(pageCurrency(model), locale);
  const lines = (n: number) => (locale === "en" ? `${enCount(n, "line")} on your menu` : `${arCount(n, ["سطر واحد", "سطران", "سطور", "سطرًا"])} في قائمتك`);
  const first = cards.find((card) => !card.family);
  const editing = open?.kind === "edit" ? cards.find((card) => card.key === open.key) : undefined;

  return (
    <div className="grid gap-3" data-cards={cards.length}>
      {heading}

      {first && (
        <div className="grid gap-1" data-preview data-help="tour.setup.flavours.preview">
          <p className="text-xs text-muted-foreground"><bdi>{say(first.item.title, language)}</bdi>{t(", as a guest sees it", "، كما يراه العميل")}</p>
          <GroupBox businessId={businessId} pageId={pageId} locale={locale} currency={currency} group={flavourGroup(first.item)!} products={menu.products}
            onEdit={() => setOpen({ kind: "edit", key: first.key })} />
        </div>
      )}

      {!cards.length && <p className="text-sm text-muted-foreground" data-none>{t("We found nothing to join.", "لم نجد أصنافًا تُدمج.")}</p>}

      <ul className="grid gap-2">
        {cards.map((card) => {
          const on = !card.family;
          const name = say(card.item.title, language);
          return (
            <li key={card.key} data-card={card.key} className={`grid gap-2 rounded-2xl p-3 ${on ? "border-2 border-foreground" : "border"}`}>
              <div className="flex items-center gap-2">
                <button type="button" role="checkbox" aria-checked={on} data-keep data-help="tour.setup.flavours.tick"
                  onClick={() => apply(on ? (state) => split(state, card.key, language) : (state) => join(state, card.family!))}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <Tick on={on} />
                  <span className="grid min-w-0"><span className="font-semibold break-words"><bdi>{name}</bdi></span><span className="text-sm text-muted-foreground">{lines(card.lines)}</span></span>
                </button>
                <Button type="button" variant="ghost" size="touch-icon" data-edit data-help="tour.setup.flavours.edit" aria-label={t(`Edit ${name}`, `عدّل ${name}`)} onClick={() => setOpen({ kind: "edit", key: card.key })}><Pencil aria-hidden="true" /></Button>
              </div>
              <ul className="flex flex-wrap gap-1.5">
                {flavoursOf(card.item).map((flavour, index) => (
                  <li key={index} className="rounded-full border px-3 py-1 text-sm">
                    <bdi>{say(flavour.name, language)}</bdi>{flavour.priceMinor !== null && <span className="text-muted-foreground tabular-nums"> {priceWords(flavour.priceMinor)}</span>}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>

      <AddButton testId="pick" help="tour.setup.flavours.own" label={t("Join items yourself", "ادمج أصنافًا بنفسك")} onPress={() => setOpen({ kind: "pick" })} />

      {editing && (
        <JoinedSheet key={editing.key} locale={locale} language={language} item={editing.item} onClose={() => setOpen(null)}
          onSave={(edit) => {
            const { family, key } = editing;
            // saving a family kept apart joins it
            apply((state) => editJoined(family ? join(state, family) : state, key, edit, language));
          }} />
      )}
      {open?.kind === "pick" && <PickSheet locale={locale} language={language} menu={menu} onClose={() => setOpen(null)} onJoin={(ids, title) => apply((state) => joinPicked(state, ids, title, language))} />}
    </div>
  );
}
