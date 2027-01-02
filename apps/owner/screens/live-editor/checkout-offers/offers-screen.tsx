// Owns "Offers at checkout" (docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md): which of its screens is open (each press adds a
// history step, so the phone's Back goes back one), the offer being made or changed, and saving: the list's switches, Save
// offer, Delete with Undo and what happens when two money-off offers meet. Excludes drawing those screens (offer-list.tsx,
// offer-card.tsx, pickers.tsx, make-your-own.tsx), the rules behind their words (offer-model.ts) and the saved shape
// (../editors/order-deal-builder.ts).
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { UNSAFE_NavigationContext, useLocation, useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { dealLabel, MAX_ORDER_DEALS, type OrderDeal } from "@/workers/phase1-foundation/src/domain/order-deals";
import { readWhole } from "@/apps/owner/number-text";
import { hearHistoryFirst } from "../../../history-first";
import { guardLeaving } from "../../../leave-guard";
import { TourButton } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { loadCatalog } from "../editors/catalog-api";
import { currencyLabel, pageCurrency } from "../editors/currency";
import type { OfferStart } from "../editors/offer-start";
import { dayDraft, dealOf, draftFromShortcut, draftOf, sharedItemOffers, type DealDraft, type Shortcut } from "../editors/order-deal-builder";
import { imageUrl, type EditorContext } from "../editors/photo-picker";
import { LeaveQuestion, useCloseWarning } from "../leave-ask";
import type { ProfileModel } from "../profile-model";
import { CheckOwn, composeOwn, FirstQuestion, NO_ANSWERS, SecondQuestion, type Answers } from "./make-your-own";
import { cardTitle, OfferCardBody, type CardContext, type CardLine } from "./offer-card";
import { KindScreen, OfferList, StackingScreen, stackingWords, WhichScreen, type OfferRow } from "./offer-list";
import { autoName, canMeet, EMPTY_MENU, itemName, money, shapeOf, stackingExample, stateLine, type CardShape, type Menu, keptNames } from "./offer-model";
import { ItemsScreen, NameScreen, TypesScreen, WhenScreen } from "./pickers";
import { MainButton, Screen } from "./parts";

type Step = "list" | "kinds" | "which" | "card" | "own1" | "own2" | "addup" | "check" | "when" | "types" | "name" | "items" | "given" | "stacking";
/** Screens about the offer being edited: without one (a reload, a finished save) the list shows instead. */
const EDITING: ReadonlySet<Step> = new Set(["card", "own1", "own2", "addup", "check", "when", "types", "name", "items", "given"]);

type Editing = {
  draft: DealDraft;
  shape: CardShape;
  isNew: boolean;
  own: boolean;
  answers: Answers;
  /** How it opened, to tell whether leaving would lose something. */
  before: string;
  /** How many steps into this screen its first card or question is. */
  depth: number;
  visit: number;
  /** Filled in from Sales. */
  fromSales?: boolean;
};

const snapshot = (draft: DealDraft, answers: Answers) => JSON.stringify([draft, answers]);
const newId = () => `d${Date.now().toString(36)}`;

export type CheckoutOffersProps = {
  ctx: EditorContext;
  model: ProfileModel;
  /** Saves a change made to the page as it is now; true when the server took it. */
  update: (change: (model: ProfileModel) => ProfileModel) => Promise<boolean>;
  onSaved: () => void;
  onBack: () => void;
  /** Sales "What to do": a quiet day to make an offer for, or an offer to change. */
  start?: OfferStart | undefined;
  troubled: boolean;
  bar: (saved: { problemOnly?: boolean }) => ReactNode;
};

export function CheckoutOffersScreen({ ctx, model, update, onSaved, onBack, start, troubled, bar }: CheckoutOffersProps) {
  const { locale } = ctx;
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const language: Locale = model.language === "ar" ? "ar" : "en";
  const unit = currencyLabel(pageCurrency(model), locale), nameUnit = currencyLabel(pageCurrency(model), language);
  const timeZone = ctx.timeZone || "Africa/Cairo";
  const deals = (model.orderDeals ?? []) as OrderDeal[];
  const bestOnly = model.orderDealsBestOnly === true;

  const [menu, setMenu] = useState<Menu | null>(null);
  const [menuFailed, setMenuFailed] = useState(false);
  const readMenu = () => {
    setMenuFailed(false);
    loadCatalog(ctx).then((catalog) => {
      const picture = (id: string | null | undefined, type: "image/avif" | "image/webp" | null | undefined) =>
        id ? imageUrl(ctx, { src: "", alt: "", mediaAssetId: id, mediaContentType: type ?? "image/avif" }) : undefined;
      setMenu({
        products: catalog.products.map((product) => ({ id: product.id, name: { en: product.title.en ?? "", ar: product.title.ar ?? "" }, priceMinor: product.priceMinor,
          categoryIds: product.categoryIds, image: picture(product.imageAssetId, product.imageContentType) })),
        categories: catalog.categories.map((category) => ({ id: category.id, name: { en: category.title.en ?? "", ar: category.title.ar ?? "" }, image: picture(category.imageAssetId, category.imageContentType) })),
      });
    }).catch(() => setMenuFailed(true));
  };
  useEffect(readMenu, []);
  const items = menu ?? EMPTY_MENU;

  // ---- which screen is open: the history state holds how many steps in, this component which screen each step is
  const location = useLocation();
  const navigate = useNavigate();
  const state = (location.state ?? {}) as { offerDepth?: number; pageDepth?: number };
  const depth = state.offerDepth ?? 0;
  const [stack, setStack] = useState<Step[]>(["list"]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const asked = stack[Math.min(depth, stack.length - 1)]!;
  const step: Step = EDITING.has(asked) && !editing ? "list" : asked;
  const to = (offerDepth: number) => navigate({ pathname: location.pathname, search: location.search }, { state: { ...state, offerDepth } });
  const push = (next: Step) => { setStack((current) => [...current.slice(0, depth + 1), next]); void to(depth + 1); };
  const back = () => { if (depth > 0) void navigate(-1); else onBack(); };
  /** Set while a finished offer is being left behind, so nothing asks about it. */
  const finished = useRef(false);
  const toList = () => { finished.current = true; setEditing(null); setProblem(""); if (depth > 0) void navigate(-depth); };
  // A reload keeps the address's steps but not the screens behind them: start again at the list.
  useEffect(() => { if (depth > 0) void navigate(-depth); }, []);

  // ---- leaving an offer with something typed asks first
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const [saving, setSaving] = useState(false);
  /** What became of the last offer saved here, told to lessons (help/) after its card closed. */
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [problem, setProblem] = useState("");
  const unsaved = () => !finished.current && Boolean(editing) && snapshot(editing!.draft, editing!.answers) !== editing!.before;
  const losing = useRef(unsaved);
  losing.current = unsaved;
  const navigator = useContext(UNSAFE_NavigationContext)?.navigator;
  const cardDepth = editing && depth >= editing.depth ? editing.depth : null;
  useEffect(() => {
    if (!navigator || cardDepth === null) return;
    return guardLeaving({ navigator, win: window, hearHistory: hearHistoryFirst, unsaved: () => losing.current(), ask: (go) => setLeaving({ go }),
      screenOf: (pathname, usr) => { const at = (usr ?? {}) as { offerDepth?: number; pageDepth?: number }; return `${pathname}|${at.pageDepth ?? 0}|${(at.offerDepth ?? 0) >= cardDepth}`; } });
  }, [navigator, cardDepth]);
  useCloseWarning(() => losing.current());

  // ---- the offer being edited
  const visits = useRef(0);
  const nameless = (draft: DealDraft) => draft.name === autoName({ ...draft, name: "" }, language, items, nameUnit) ? { ...draft, name: "" } : draft;
  function openCard(draft: DealDraft, isNew: boolean, at: number, extra: Partial<Editing> = {}) {
    finished.current = false;
    setProblem("");
    setSaveState("idle");
    setPendingBest(bestOnly);
    setEditing({ draft, shape: shapeOf(draft), isNew, own: false, answers: NO_ANSWERS, before: snapshot(draft, NO_ANSWERS), depth: at, visit: ++visits.current, ...extra });
    push(extra.own ? "own1" : "card");
  }
  const edit = (change: Partial<DealDraft>) => { setProblem(""); setEditing((current) => (current ? { ...current, draft: { ...current.draft, ...change } } : current)); };
  const answer = (change: Partial<Answers>) => { setProblem(""); setEditing((current) => (current ? { ...current, answers: { ...current.answers, ...change } } : current)); };

  // ---- saving
  const [pendingBest, setPendingBest] = useState(bestOnly);
  const [deleted, setDeleted] = useState<{ deal: OrderDeal; index: number } | null>(null);
  async function store(change: (current: OrderDeal[]) => OrderDeal[], best?: boolean): Promise<boolean> {
    setSaving(true);
    const ok = await update((current) => {
      const next = change((current.orderDeals ?? []) as OrderDeal[]);
      return { ...current, orderDeals: next.length ? next : undefined, ...(best === undefined ? {} : { orderDealsBestOnly: best || undefined }) } as ProfileModel;
    });
    setSaving(false);
    if (ok) onSaved();
    return ok;
  }

  const final = editing ? (editing.own ? composeOwn(editing.draft, editing.answers) : editing.draft) : null;
  /** The offer as it would be saved, or why it cannot be yet. */
  function offerToSave(): OrderDeal | string {
    if (!final) return "";
    if (editing!.shape === "gift" && !editing!.own && readWhole(final.get) === 0) return say("Say how many they get free, 1 or more.", "حدد عدد المنتجات المجانية، 1 أو أكثر.");
    const made = dealOf(final, locale);
    if (typeof made === "string") return made;
    const name = final.name.trim() || autoName(final, language, items, nameUnit);
    return { ...made, name, ...keptNames(deals.find((one) => one.id === made.id), name) };
  }
  const meets = (deal: OrderDeal) => deals.find((other) => other.id !== deal.id && canMeet(other, deal));

  async function saveOffer(asksStacking: boolean) {
    const deal = offerToSave();
    if (typeof deal === "string") { setProblem(deal); return; }
    if (asksStacking && editing!.isNew && meets(deal)) { push("addup"); return; }
    if (editing!.isNew && deals.length >= MAX_ORDER_DEALS) { setProblem(say(`You already have ${MAX_ORDER_DEALS} offers. Delete one to add another.`, `لديك ${MAX_ORDER_DEALS} عرضًا بالفعل. احذف عرضًا لتضيف غيره.`)); return; }
    setSaveState("saving");
    const ok = await store((current) => current.some((one) => one.id === deal.id) ? current.map((one) => (one.id === deal.id ? deal : one)) : [...current, deal],
      editing!.isNew && meets(deal) ? pendingBest : undefined);
    setSaveState(ok ? "saved" : "failed");
    if (ok) { setDeleted(null); toList(); }
    else setProblem(say("Not saved. Try again.", "لم يُحفظ. حاول مرة أخرى."));
  }

  function remove() {
    const index = deals.findIndex((one) => one.id === editing!.draft.id);
    const deal = deals[index];
    if (!deal) return;
    void store((current) => current.filter((one) => one.id !== deal.id)).then((ok) => { if (ok) setDeleted({ deal, index }); });
    toList();
  }
  function undoDelete() {
    const gone = deleted!;
    setDeleted(null);
    void store((current) => current.some((one) => one.id === gone.deal.id) ? current : [...current.slice(0, gone.index), gone.deal, ...current.slice(gone.index)]);
  }

  // ---- from Sales: a quiet day and hours to fill in, or an offer there is already
  const [note, setNote] = useState("");
  const started = useRef(false);
  useEffect(() => {
    // Waits for the reload rewind above, and for the menu so an offer's own name is told from a filled one.
    if (started.current || !start || depth > 0 || !menu) return;
    started.current = true;
    if (start.kind === "day") {
      if (deals.length >= MAX_ORDER_DEALS) setNote(say(`You already have ${MAX_ORDER_DEALS} offers here. Delete one to add another.`, `لديك ${MAX_ORDER_DEALS} عرضًا هنا بالفعل. احذف عرضًا لتضيف غيره.`));
      else openCard(dayDraft(start, newId()), true, 1, { fromSales: true });
    } else if (start.kind === "deal") {
      const deal = deals.find((one) => one.id === start.id);
      if (deal) openCard(nameless(draftOf(deal)), false, 1);
      else setNote(say("That offer is no longer here.", "هذا العرض لم يعد موجودًا."));
    }
  }, [menu, depth]);

  // ---- drawing
  const drafts = deals.map(draftOf);
  const shared = sharedItemOffers(drafts, items.products);
  const titleOf = (deal: OrderDeal) => dealLabel(deal, language);
  const now = new Date();
  const rows: OfferRow[] = deals.map((deal, index) => {
    const overlap = shared.get(deal.id);
    const first = overlap && deals.find((one) => one.id === overlap.first.id);
    return { id: deal.id, title: titleOf(deal), on: deal.on, state: stateLine(deal, now, timeZone, drafts[index]!, items, locale, unit),
      warning: first ? say(`${itemName(items, overlap!.itemIds[0]!, locale)}${overlap!.itemIds.length > 1 ? ` (+${overlap!.itemIds.length - 1})` : ""} is also in “${titleOf(first)}”. That one goes first, this one gets only what is left.`,
        `${itemName(items, overlap!.itemIds[0]!, locale)}${overlap!.itemIds.length > 1 ? ` (+${overlap!.itemIds.length - 1})` : ""} موجود أيضًا في «${titleOf(first)}». ذلك العرض يُطبَّق أولًا، وهذا يحصل على ما يتبقى فقط.`) : undefined };
  });

  const card: CardContext = { locale, language, unit, nameUnit, menu: items, deliveryFeeMinor: (model.orderCharges as OrderCharges | undefined)?.delivery?.deliveryFeeMinor ?? 2000 };
  /** The warning of the offer on screen, against the offers as they would be with it. */
  const warning = (() => {
    const deal = editing ? offerToSave() : "";
    if (typeof deal === "string") return undefined;
    const all = deals.some((one) => one.id === deal.id) ? deals.map((one) => (one.id === deal.id ? deal : one)) : [...deals, deal];
    const hit = sharedItemOffers(all.map(draftOf), items.products).get(deal.id);
    const first = hit && all.find((one) => one.id === hit.first.id);
    return first ? say(`${itemName(items, hit!.itemIds[0]!, locale)} is also in “${titleOf(first)}”. That one goes first, this one gets only what is left.`,
      `${itemName(items, hit!.itemIds[0]!, locale)} موجود أيضًا في «${titleOf(first)}». ذلك العرض يُطبَّق أولًا، وهذا يحصل على ما يتبقى فقط.`) : undefined;
  })();

  const openLine = (line: CardLine) => push(line);
  const stacking = (first: OrderDeal | undefined, second: OrderDeal | undefined) => {
    if (!first || !second) return undefined;
    const example = stackingExample(first, second, unit);
    return { amount: money(example.amount, unit), first: titleOf(first), second: titleOf(second), both: example.both, bigger: example.bigger };
  };
  /** Any two money-off offers that can meet, for the list's line. */
  const pair = () => {
    for (const [index, deal] of deals.entries()) {
      const other = deals.slice(0, index).find((one) => canMeet(one, deal));
      if (other) return stacking(other, deal);
    }
    return undefined;
  };

  function screen(): ReactNode {
    if (step === "kinds") {
      return <KindScreen locale={locale} unit={unit} onBack={back} onPick={(kind) => {
        if (kind === "items") return push("which");
        const id = newId();
        if (kind === "money") openCard({ ...draftFromShortcut("order_pct", id), off: "10", min: "" }, true, depth + 1);
        else if (kind === "delivery") openCard(draftFromShortcut("free_delivery", id), true, depth + 1);
        else openCard({ ...draftFromShortcut("blank", id), off: "10", pct: "20" }, true, depth + 1, { own: true });
      }} />;
    }
    /** Why a save did not go through: shown above the button of the screen that saves. */
    const failed = <>
      {problem && <p role="alert" className="text-center text-sm text-destructive">{problem}</p>}
      {troubled && bar({ problemOnly: true })}
    </>;
    if (step === "which") {
      return <WhichScreen locale={locale} onBack={back} onPick={(shortcut: Shortcut) => openCard(draftFromShortcut(shortcut, newId()), true, depth + 1)} />;
    }
    if (step === "stacking") {
      return <StackingScreen locale={locale} example={pair()} bestOnly={pendingBest} onPick={setPendingBest} onBack={back} busy={saving}
        note={failed} doneWords={say("Save", "حفظ")} onDone={() => void store((current) => current, pendingBest).then((ok) => { if (ok) back(); else setProblem(say("Not saved. Try again.", "لم يُحفظ. حاول مرة أخرى.")); })} />;
    }
    if (editing && final) {
      const { draft } = editing;
      if (step === "when") return <WhenScreen locale={locale} timeZone={timeZone} draft={draft} onBack={back} onDone={(when) => { edit(when); back(); }} />;
      if (step === "types") return <TypesScreen locale={locale} draft={draft} onBack={back} onDone={(modes) => { edit({ modes }); back(); }} />;
      if (step === "name") return <NameScreen locale={locale} language={language} name={draft.name} auto={autoName({ ...final, name: "" }, language, items, nameUnit)} onBack={back} onDone={(name) => { edit({ name }); back(); }} />;
      if (step === "items" || step === "given") {
        if (!menu) {
          return (
            <Screen testId="items" locale={locale} title={say("On which items?", "على أي منتجات؟")} onBack={back}>
              {menuFailed ? <div className="grid gap-2"><p role="alert">{say("Your menu could not be loaded.", "تعذر تحميل قائمتك.")}</p><MainButton onClick={readMenu}>{say("Try again", "حاول مرة أخرى")}</MainButton></div>
                : <p role="status" className="text-muted-foreground">{say("Loading items", "جار تحميل المنتجات")}</p>}
            </Screen>
          );
        }
        const free = step === "given";
        const bought = { scope: draft.scope, ids: draft.productIds, categoryIds: draft.categoryIds };
        const given = { scope: draft.freeScope, ids: draft.freeIds, categoryIds: draft.freeCategoryIds };
        const two = editing.own ? editing.answers.reward === "other_free" : draft.other;
        return <ItemsScreen tour={<TourButton sub="page-offer-items" />} key={step} locale={locale} unit={unit} menu={menu} side={free ? given : bought} taken={two ? (free ? bought : given) : undefined} onBack={back}
          onDone={(side) => {
            edit(free ? { freeScope: side.scope, freeIds: side.ids, freeCategoryIds: side.categoryIds } : { scope: side.scope, productIds: side.ids, categoryIds: side.categoryIds });
            back();
          }} />;
      }
      const asked = { draft, answers: editing.answers, ctx: card, edit, open: openLine, onBack: back };
      if (step === "own1") return <FirstQuestion {...asked} answer={(condition) => answer({ condition, reward: condition === editing.answers.condition ? editing.answers.reward : null })} onNext={() => push("own2")} />;
      if (step === "own2") {
        return <SecondQuestion {...asked} answer={(reward) => {
          answer({ reward });
          if (reward === "next_cheaper" && !draft.pct) edit({ pct: "50" });
          if (reward === "other_free" || reward === "next_free" || reward === "next_cheaper") { if (!(readWhole(draft.get))) edit({ get: "1" }); }
        }} onNext={() => {
          const deal = offerToSave();
          if (typeof deal === "string") { setProblem(deal); return; }
          push(meets(deal) ? "addup" : "check");
        }} />;
      }
      if (step === "check") {
        const deal = offerToSave();
        return <CheckOwn draft={draft} answers={editing.answers} ctx={card} open={openLine} onBack={back} saving={saving} problem={problem} warning={warning}
          stacking={typeof deal !== "string" && meets(deal) ? stackingWords(pendingBest, locale) : undefined} onStacking={() => push("addup")}
          onSave={() => void saveOffer(false)} />;
      }
      if (step === "addup") {
        const deal = offerToSave();
        const from = stack[depth - 1];
        const other = typeof deal === "string" ? undefined : meets(deal);
        return <StackingScreen locale={locale} saves={from === "card"} example={typeof deal === "string" ? undefined : stacking(other, deal)} bestOnly={pendingBest} onPick={setPendingBest} onBack={back} busy={saving} note={failed}
          doneWords={from === "check" ? say("Done", "تم") : from === "own2" ? say("Next", "التالي") : say("Save offer", "حفظ العرض")}
          onDone={() => { if (from === "check") back(); else if (from === "own2") push("check"); else void saveOffer(false); }} />;
      }
      return (
        <Screen testId="card" tour={<TourButton sub="page-offer-card" />} help="offers.editor" key={editing.visit} locale={locale} title={cardTitle(editing.shape, draft, locale)} onBack={back}
          footer={<>
            {failed}
            <MainButton help="offers.save" busy={saving} onClick={() => void saveOffer(true)}>{saving ? say("Saving…", "جارٍ الحفظ…") : say("Save offer", "حفظ العرض")}</MainButton>
            {!editing.isNew && (
              <Button type="button" variant="ghost" className="min-h-11 text-destructive" data-help="tour.deal.delete" onClick={remove}>
                <Trash2 aria-hidden="true" />{say("Delete this offer", "حذف هذا العرض")}
              </Button>
            )}
          </>}>
          {editing.fromSales && <p role="status" className="rounded-xl bg-muted px-3 py-2 text-sm">{say("Filled in from your sales: the quiet day and hours. Type the percent off, save, then publish your page.", "ملأنا العرض من مبيعاتك باليوم والساعات الهادئة. اكتب نسبة الخصم، ثم احفظ، ثم انشر صفحتك.")}</p>}
          <OfferCardBody shape={editing.shape} draft={draft} ctx={card} edit={edit} open={openLine} warning={warning} />
        </Screen>
      );
    }
    return (
      <OfferList locale={locale} rows={rows} bestOnly={bestOnly} note={note} justSaved={saveState === "saved"} onBack={() => { if (depth > 0) void navigate(-depth - 1); else onBack(); }}
        onOpen={(id) => { setDeleted(null); setNote(""); openCard(nameless(draftOf(deals.find((one) => one.id === id)!)), false, depth + 1); }}
        onSwitch={(id, on) => void store((current) => current.map((one) => (one.id === id ? { ...one, on } : one)))}
        onNew={() => { setDeleted(null); setNote(""); push("kinds"); }}
        onStacking={() => { setPendingBest(bestOnly); push("stacking"); }}
        footer={deleted ? (
          <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-primary px-4 py-2 text-primary-foreground">
            <span className="grid min-w-0"><b>{say("Offer deleted", "تم حذف العرض")}</b><span className="truncate text-sm">{titleOf(deleted.deal)}</span></span>
            <button type="button" className="min-h-11 shrink-0 font-bold underline underline-offset-4" onClick={undoDelete}>{say("Undo", "تراجع")}</button>
          </div>
        ) : undefined} />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="checkout-offers">
      <div className="min-h-0 flex-1">{screen()}</div>
      {step === "list" && bar({})}
      <span hidden data-help-report="offers.save" data-help-state={saveState} />
      {leaving && <LeaveQuestion locale={locale} onStay={() => setLeaving(null)} onLeave={() => { const next = leaving; finished.current = true; setLeaving(null); setEditing(null); next.go(); }} />}
    </div>
  );
}
