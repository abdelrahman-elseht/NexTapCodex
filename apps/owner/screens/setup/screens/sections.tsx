// The "sections" screen of the new setup (piece G of docs/specs/ui-refactor/ONBOARDING.md): "Are these your sections?".
// The menu read from the photos arrives here and is saved as it is; the owner renames, orders, merges and adds sections,
// and ticks the ideas for more of them. With nothing read it is "Add your menu" (sections-add.tsx). Excludes the rules
// (menu-model.ts, menu-lists.ts), the saving (use-menu.ts) and the windows (menu-sheets.tsx).
import { useRef, useState } from "react";
import { Keyboard, Loader2, Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogCategory, CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { useReading, useUploads } from "../reading";
import { useSetup, useStepFrame } from "../step";
import { MenuChips, chipsOf } from "./menu-chips";
import { sectionPhoto, Tick } from "./menu-fields";
import { dropIdea, ideasFor, suggestSections, takeIdea, READY_SECTIONS } from "./menu-lists";
import { move, movedTo, say } from "./menu-model";
import { SectionList } from "./menu-section-list";
import { AddButton, ItemSheet, PasteSheet, ReadySheet, SectionSheet, UnclearSheet } from "./menu-sheets";
import { AddMenu, hasCommon, toggleCommon } from "./sections-add";
import { SetupRow } from "./setup-row";
import { useMenu, type Menu } from "./use-menu";
import { usePlanFeatures } from "@/apps/owner/plan-features";

type Window = { kind: "section"; section: CatalogCategory | null } | { kind: "item" } | { kind: "paste" } | { kind: "ready"; id: string } | null;

export default function Screen() {
  const { locale, ctx, model } = useSetup();
  const itemLimit = usePlanFeatures(ctx.businessId)?.itemLimit ?? 300;
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const reading = useReading();
  const uploads = useUploads();
  const menuState = useMenu();
  const { menu, marks, language } = menuState;
  const [open, setOpen] = useState<Window>(null);
  const [hint, setHint] = useState("");
  /** What the open section window still holds. */
  const kept = useRef<(() => void) | null>(null);

  const view = !menu ? "loading" : menuState.arriving ? "reading"
    : !marks.read && (marks.hand || (!menu.products.length && !menu.categories.length)) ? "add" : "list";

  useStepFrame({
    ...(view === "list" ? { primary: t("These are right", "الأقسام صحيحة") } : {}),
    disabled: view === "loading",
    hint: hint || menuState.problem,
    keep: () => kept.current?.(),
    // a menu put in by hand is looked over as sections before moving on; Back returns to adding
    ...(view === "list" && !marks.read ? { onBack: () => menuState.mark((now) => ({ ...now, hand: true })) } : {}),
    onPrimary: async () => {
      if (await menuState.flush()) {
        if (view !== "add" || !menu?.products.length) return true;
        menuState.mark((now) => ({ ...now, hand: false }));
        window.scrollTo(0, 0);
        return false;
      }
      setHint(t("Your menu is not saved yet. Press again.", "لم تُحفظ قائمتك بعد. اضغط مرة أخرى."));
      return false;
    },
  });

  /** Every change on this screen: a menu begun by hand stays on "Add your menu". */
  function change(next: (draft: CatalogDraft) => CatalogDraft) {
    setHint("");
    if (view === "add") menuState.mark((now) => ({ ...now, hand: true }));
    void menuState.change(next);
  }

  /** A section merged or deleted: the idea that made it, or would make it again, is not offered again. */
  function dismiss(gone: CatalogCategory) {
    menuState.mark((now) => {
      const ticked = Object.keys(now.ideas).filter((id) => now.ideas[id]!.section === gone.id);
      const ideas = Object.fromEntries(Object.entries(now.ideas).filter(([id]) => !ticked.includes(id)));
      return { ...now, ideas, dismissed: [...new Set([...now.dismissed, ...ticked, ...ideasFor(gone.title)])] };
    });
  }

  if (!menu) {
    return (
      <div className="grid gap-3">
        <h1 className="text-2xl font-semibold">{t("Are these your sections?", "هل هذه أقسام قائمتك؟")}</h1>
        {menuState.problem
          ? <Button type="button" variant="secondary" size="touch" onClick={menuState.retry}>{t("Try again", "حاول مرة أخرى")}</Button>
          : <LoadingState />}
      </div>
    );
  }

  const count = (n: number) => (locale === "en" ? enCount(n, "item") : arCount(n, ["صنف واحد", "صنفان", "أصناف", "صنفًا"]));
  const pages = marks.pages === 1 ? t("your menu page", "صفحة من قائمتك") : t(`your ${marks.pages} menu pages`, arCount(marks.pages, ["صفحة واحدة", "صفحتين", "صفحات", "صفحة"]) + " من قائمتك");
  const addOwn = <AddButton testId="section" help="tour.setup.sections.own" label={t("Add your own section", "أضف قسمًا من عندك")} onPress={() => setOpen({ kind: "section", section: null })} />;
  const list = menu.categories.length > 0 && (
    <SectionList ctx={ctx} menu={menu} onEdit={(section) => setOpen({ kind: "section", section })}
      onMove={(from, to) => change((draft) => ({ ...draft, categories: move(draft.categories, from, to) }))} />
  );
  const failed = reading.menuFailed && !menuState.arriving && (
    <div role="status" className="grid gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-800">
      {t("We could not read your menu photos.", "لم نتمكن من قراءة صور قائمتك.")}
      <Button type="button" variant="outline" size="touch" data-read-again onClick={uploads.retry}>{t("Read them again", "اقرأها مرة أخرى")}</Button>
    </div>
  );

  return (
    <div className="grid gap-3" data-view={view}>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{view === "add" ? t("Add your menu", "أضف قائمتك") : t("Are these your sections?", "هل هذه أقسام قائمتك؟")}</h1>
        {view === "add" && <p className="text-sm text-muted-foreground">{t("Without reading photos.", "بدون قراءة الصور.")}</p>}
        {view === "list" && menu.products.length > 0 && (
          <p className="text-sm text-muted-foreground" data-read-line>
            {marks.read && marks.pages > 0 ? t(`Read from ${pages}: ${count(menu.products.length)}.`, `قرأنا ${pages}: ${count(menu.products.length)}.`) : t(`${count(menu.products.length)} in your menu.`, `في قائمتك ${count(menu.products.length)}.`)}
          </p>
        )}
        {marks.over > 0 && view === "list" && <p role="status" className="text-sm text-red-800">{t(`Your menu holds up to ${itemLimit} items: ${count(marks.over)} left out.`, `تتسع القائمة لـ${itemLimit} صنف: لم نضف ${count(marks.over)}.`)}</p>}
      </div>
      {failed}

      {view === "reading" && (
        <>
          <div role="status" className="flex items-center gap-3 rounded-2xl border p-3">
            <Loader2 aria-hidden="true" className="size-5 shrink-0 motion-safe:animate-spin" />
            <span className="grid min-w-0">
              <span className="font-semibold">{reading.menuCount > 1 ? t(`Reading your menu: ${reading.menuCount} pages`, `نقرأ قائمتك: ${arCount(reading.menuCount, ["صفحة واحدة", "صفحتان", "صفحات", "صفحة"])}`) : t("Reading your menu", "نقرأ قائمتك")}</span>
              <span className="text-sm text-muted-foreground">{t("You can start with what is ready.", "يمكنك البدء بما هو جاهز.")}</span>
            </span>
          </div>
          {list}
          <div aria-hidden="true" className="grid">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex min-h-[58px] items-center gap-3 border-b">
                <span className="size-11 shrink-0 rounded-xl bg-muted motion-safe:animate-pulse" />
                <span className="grid gap-2"><span className="h-3 w-36 rounded bg-muted motion-safe:animate-pulse" /><span className="h-3 w-24 rounded bg-muted motion-safe:animate-pulse" /></span>
              </div>
            ))}
          </div>
          {addOwn}
          <SetupRow icon={Keyboard} testId="type-wait" help="tour.setup.sections.wait" title={t("Type items while you wait", "اكتب أصنافًا أثناء الانتظار")} sub={t("We never change what you typed", "لا نغيّر ما كتبته")}
            end={<span aria-hidden="true" />} onPress={() => setOpen({ kind: "item" })} />
        </>
      )}

      {view === "list" && (
        <>
          {menu.categories.length > 0 && <MenuChips chips={chipsOf(menu.categories, (section) => say(section.title, locale), (section) => sectionPhoto(ctx, section, menu.products))} />}
          {list}
          <Ideas menu={menuState} draft={menu} onEdit={(section) => setOpen({ kind: "section", section })} />
          {addOwn}
        </>
      )}

      {view === "add" && (
        <>
          <AddMenu locale={locale} menu={menu} onChange={change} onType={() => setOpen({ kind: "item" })} onPaste={() => setOpen({ kind: "paste" })}
            onReady={(ready) => setOpen({ kind: "ready", id: ready.id })} onSection={(section) => setOpen({ kind: "section", section })} />
          {addOwn}
        </>
      )}

      {open?.kind === "section" && <SectionSheet ctx={ctx} language={language} menu={menu} onChange={change} onClose={() => setOpen(null)} section={open.section} keep={kept} onGone={dismiss} />}
      {open?.kind === "item" && <ItemSheet ctx={ctx} language={language} menu={menu} onChange={change} onClose={() => setOpen(null)} currency={currencyLabel(pageCurrency(model), locale)} />}
      {open?.kind === "paste" && <PasteSheet ctx={ctx} language={language} menu={menu} onChange={change} onClose={() => setOpen(null)} />}
      {open?.kind === "ready" && READY_SECTIONS.filter((ready) => ready.id === open.id).map((ready) => (
        <ReadySheet key={ready.id} ctx={ctx} ready={ready} chosen={hasCommon(menu, ready)} onToggle={(title) => toggleCommon(menu, ready, title, change)} onClose={() => setOpen(null)} />
      ))}
      {view === "list" && !open && marks.unclear && (
        <UnclearSheet ctx={ctx} pages={marks.unclear.pages} total={marks.unclear.total} onRetake={uploads.retakeMenu} onType={() => setOpen({ kind: "item" })}
          onClose={() => menuState.mark((now) => ({ ...now, unclear: null }))} />
      )}
    </div>
  );
}

/** "Ideas for you": sections the menu could use, each saying what moves into it. Ticked ones are in the menu already. */
function Ideas({ menu, draft, onEdit }: { menu: Menu; draft: CatalogDraft; onEdit: (section: CatalogCategory) => void }) {
  const { locale, marks } = menu;
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const names = (ids: string[]) => draft.categories.filter((section) => ids.includes(section.id)).map((section) => say(section.title, locale)).join(t(" and ", " و"));
  const moves = (n: number, from: string) => t(`Moves ${enCount(n, "item")} here from ${from}`, `ننقل إليه ${arCount(n, ["صنفًا واحدًا", "صنفين", "أصناف", "صنفًا"])} من ${from}`);

  const ticked = Object.entries(marks.ideas).flatMap(([id, moved]) => {
    const section = draft.categories.find((entry) => entry.id === moved.section);
    return section ? [{ id, title: say(section.title, locale), note: moves(Object.keys(moved.from).length, names(Object.values(moved.from)) || t("other sections", "أقسام أخرى")), on: true, section, moved }] : [];
  });
  const offered = suggestSections(draft, marks.dismissed).filter((idea) => !ticked.some((entry) => entry.id === idea.id));

  function take(idea: (typeof offered)[number]): CatalogCategory {
    const { moved } = takeIdea(draft, idea);
    const section: CatalogCategory = { id: moved.section, title: moved.title };
    menu.mark((now) => ({ ...now, ideas: { ...now.ideas, [idea.id]: moved } }));
    void menu.change((now) => ({
      ...now,
      categories: now.categories.some((entry) => entry.id === section.id) ? now.categories : [...now.categories, section],
      products: now.products.map((product) => (product.id in moved.from ? { ...product, categoryIds: movedTo(product, section.id, moved.from[product.id]) } : product)),
    }));
    return section;
  }
  function drop(entry: (typeof ticked)[number]) {
    menu.mark((now) => { const ideas = { ...now.ideas }; delete ideas[entry.id]; return { ...now, ideas }; });
    void menu.change((now) => dropIdea(now, entry.moved));
  }

  const rows = [
    ...ticked.map((entry) => ({ id: entry.id, title: entry.title, note: entry.note, on: true, press: () => drop(entry), edit: () => onEdit(entry.section) })),
    ...offered.map((idea) => ({ id: idea.id, title: say(idea.title, locale), note: moves(idea.items.length, names(idea.from.map((section) => section.id))), on: false, press: () => { take(idea); }, edit: () => onEdit(take(idea)) })),
  ];
  if (!rows.length) return null;
  return (
    <section className="grid" aria-label={t("Ideas for you", "أفكار لك")} data-ideas>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{t("Ideas for you", "أفكار لك")}</h2>
        <span className="text-xs text-muted-foreground">{t("Tick to add", "علّم للإضافة")}</span>
      </div>
      {rows.map((row) => (
        <div key={row.id} data-idea={row.id} className="flex min-h-[52px] items-center gap-2 border-b">
          <button type="button" role="checkbox" data-help="tour.setup.sections.idea" aria-checked={row.on} onClick={row.press} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Tick on={row.on} />
            <span className="grid min-w-0"><span className="font-semibold break-words"><bdi>{row.title}</bdi></span><span className="text-sm break-words text-muted-foreground">{row.note}</span></span>
          </button>
          <Button type="button" variant="outline" size="touch-icon" aria-label={t(`Edit ${row.title}`, `عدّل ${row.title}`)} onClick={row.edit}><Pencil aria-hidden="true" /></Button>
        </div>
      ))}
    </section>
  );
}
