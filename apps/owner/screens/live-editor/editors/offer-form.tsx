// Owns the offer card, laid out like what a customer opens: photo and sticker, name and items, price, end, a box for
// each choice group, and which of its views is open (the items, "What are you adding?", one group, a line not on the
// menu, "Name and more"). Excludes loading, saving and ending (offers-editor.tsx) and the stored shape (offer-draft.ts).
import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { dateClockTime, zoneWords } from "@/apps/shared/clock";
import { localInputToUtc } from "@/apps/shared/schedule-time";
import { cn } from "@/apps/shared/utils";
import { plainDigits, priceProblem, readHundredths } from "@/apps/owner/number-text";
import { TONE_TEXT } from "@/apps/owner/order-history/change";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { GroupBox } from "@/apps/owner/screens/catalog/group-box";
import { money } from "@/apps/owner/screens/catalog/offer-view";
import { OptionFlow } from "@/apps/owner/screens/catalog/option-flow";
import { orderLimit } from "@/apps/owner/screens/catalog/option-model";
import { nameOf } from "@/apps/owner/screens/catalog/product-row";
import { addButton, DiscardLine, QuietLine, SheetFrame } from "@/apps/owner/screens/catalog/sheet-parts";
import { Sticker, StickerRow } from "@/apps/owner/screens/catalog/sticker";
import { defaultOfferStickerText, isOfferStickerKind } from "@/workers/phase1-foundation/src/domain/offer-stickers";
import { pick } from "../copy";
import { currencyLabel } from "./currency";
import { EditorFooter } from "./editor-footer";
import { INCLUDES_MAX, itemsSum, oldPrice, withItems, type DraftError, type Editing } from "./offer-draft";
import { OfferItems } from "./offer-items";
import { OfferLineView, OfferMore } from "./offer-more";
import { offerWindowFor, type OfferBadge, type OfferPage, type OfferSchedule } from "./offers-api";
import { PhotoPicker, imageUrl, type EditorContext } from "./photo-picker";

type View = { name: "card" | "more" | "line" | "add" } | { name: "items"; from: "card" | "more" } | { name: "group"; id: string };

export function OfferForm({ ctx, products, offers, page, editing, setEditing, note, problem, onBack, onSave, onOpen, ending }: {
  ctx: EditorContext; products: CatalogProduct[]; offers: readonly OfferSchedule[]; page: OfferPage;
  editing: Editing; setEditing: (next: Editing | ((now: Editing) => Editing)) => void;
  /** What Sales filled in, said at the top. */
  note: string | null;
  /** Why the last save was refused, and where the thing to fix is. */
  problem: { message: string; at?: DraftError["at"] | undefined } | null;
  /** Back to the list of offers. */
  onBack: () => void; onSave: () => Promise<boolean>;
  /** Leaves this card for another offer's, the one that already holds an item. */
  onOpen: (offer: OfferSchedule) => void;
  /** How a saved offer is ended, shown under "Name and more". */
  ending: ReactNode;
}) {
  const { locale } = ctx;
  const unit = currencyLabel(ctx.currency, locale);
  const [view, setView] = useState<View>(() => !editing.offer && !editing.productIds.length ? { name: "items", from: "card" } : { name: "card" });
  const [opened] = useState(() => JSON.stringify(editing));
  // Typed work is asked about first: what is being left for (the list, or another offer's card).
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const [endsOpen, setEndsOpen] = useState(false);
  // Onto what is there now: a photo finishes uploading after more was typed, and must not bring the older values back.
  const set = (patch: Partial<Editing>) => setEditing((now) => ({ ...now, ...patch }));
  const card = () => setView({ name: "card" });
  const leaveFor = (go: () => void) => { if (JSON.stringify(editing) !== opened) setLeaving({ go }); else go(); };
  const back = () => leaveFor(onBack);
  const discard = leaving && <DiscardLine locale={locale} onKeep={() => setLeaving(null)} onDiscard={leaving.go} />;

  // A refused save goes to the view that holds what is wrong.
  useEffect(() => {
    if (problem?.at === "more") setView({ name: "more" });
    else if (problem?.at === "items") setView({ name: "items", from: "card" });
  }, [problem]);

  const chosen = editing.productIds.map((id) => products.find((product) => product.id === id));
  const names = chosen.map((product) => product ? nameOf(product, locale) : pick(locale, "An item no longer on your menu", "صنف لم يعد في قائمتك")).join(pick(locale, ", ", "، "));

  const escape = (inner: ReactNode, leave: () => void, covered = false) => <div className={covered ? "hidden" : "flex min-h-0 flex-1 flex-col"} onKeyDown={(event) => {
    if (event.key !== "Escape") return;
    // Goes back one view; without this it would close the whole offers window.
    event.preventDefault();
    event.stopPropagation();
    leave();
  }}>{inner}</div>;

  // What covers the card for one step. The card stays mounted under it, hidden: a photo still uploading there would
  // otherwise be dropped (photo-picker.tsx deletes an upload whose field is gone).
  const step = (): ReactNode => {
    if (view.name === "items") {
      const run = offerWindowFor(editing.offer, undefined, new Date());
      const taken = new Map<string, { name: string; open?: (() => void) | undefined }>();
      for (const other of offers) {
        const starts = other.startsAtUtc ? Date.parse(other.startsAtUtc) : -Infinity, ends = other.endsAtUtc ? Date.parse(other.endsAtUtc) : Infinity;
        if (other.id === editing.offer?.id || !(starts < Date.parse(run.endsAtUtc) && ends > Date.parse(run.startsAtUtc))) continue;
        const name = (locale === "ar" && other.draft.titleAr) || other.draft.title || pick(locale, "another offer", "عرض آخر");
        // The card opens one-price offers; a percent off one item is changed where it was made.
        const open = other.draft.discount.type === "price" ? () => leaveFor(() => onOpen(other)) : undefined;
        for (const id of other.draft.productIds) taken.set(id, { name, open });
      }
      const leave = () => { if (view.from === "more") setView({ name: "more" }); else if (editing.productIds.length) card(); else back(); };
      return escape(<>
        <OfferItems ctx={ctx} products={products} picked={editing.productIds} taken={taken} unit={unit} onBack={leave}
          onUse={(ids) => { setEditing(withItems(editing, ids, products)); setView({ name: view.from }); }} />
        {discard}
      </>, leave);
    }
    if (view.name === "add" || view.name === "group") {
      const room = editing.productIds.length + editing.lines.length < INCLUDES_MAX;
      return <OptionFlow key={view.name === "group" ? view.id : "add"} businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} pageLanguage={page.pageLanguage} currency={unit}
        itemId="" itemName={editing.title} products={products} options={editing.options} groupId={view.name === "group" ? view.id : undefined}
        onChange={(options) => set({ options })} onClose={card} bundle={{ onLine: room ? () => setView({ name: "line" }) : undefined }} />;
    }
    if (view.name === "line") return escape(<OfferLineView locale={locale} first={page.pageLanguage} onBack={card} onAdd={(line) => { set({ lines: [...editing.lines, line] }); card(); }} />, card);
    if (view.name === "more") return escape(<OfferMore locale={locale} unit={unit} products={products} editing={editing} names={names} set={set} problem={problem?.message ?? null}
      ending={ending} onItems={() => setView({ name: "items", from: "more" })} onBack={card} />, card);
    return null;
  };
  const over = step();

  const first = chosen[0];
  const image = editing.imageAssetId ? { src: "", alt: "", mediaAssetId: editing.imageAssetId, ...(editing.imageType ? { mediaContentType: editing.imageType } : {}) }
    : first?.imageAssetId ? { src: "", alt: "", mediaAssetId: first.imageAssetId, ...(first.imageContentType ? { mediaContentType: first.imageContentType } : {}) } : null;
  const price = readHundredths(editing.price);
  const sum = itemsSum(editing.productIds, products);
  const before = oldPrice(editing, products);
  const percent = before !== null && typeof price === "number" && before > price ? Math.round((1 - price / before) * 100) : null;
  const priceError = priceProblem(editing.price, locale);
  // The name and text as the owner's own language has them, falling back to the offer's main ones.
  const title = (locale === "ar" && editing.titleAr) || editing.title;
  const description = (locale === "ar" && editing.descriptionAr) || editing.description;
  const extras = editing.lines.map((line) => line[locale] || line.en || line.ar || "");
  const limit = orderLimit(editing.options, locale);
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  const saved = editing.offer?.endsAtUtc;
  // Every time on the card is the café's own clock, and says whose it is.
  const typedEnd = editing.endsAt ? localInputToUtc(editing.endsAt, page.timezone) : "";
  const zone = zoneWords(page.timezone, locale);
  const written = (at: string) => `${dateClockTime(at, locale, { day: "numeric", month: "short" }, page.timezone)} ${zone}`;
  const endsShown = typedEnd ? written(typedEnd) : saved ? written(saved) : pick(locale, "After 7 days", "بعد ٧ أيام");
  // Picking a shape starts its own words; the same one tapped again keeps what is typed.
  const sticker = (badge: OfferBadge) => { if (badge !== editing.badge) set({ badge, autoBadge: false, ...(isOfferStickerKind(badge) ? { stickerText: defaultOfferStickerText(badge) } : {}) }); };

  const front = escape(<>
    <SheetFrame locale={locale} inline help="offers.form" title={editing.offer ? pick(locale, "Change offer", "تعديل العرض") : pick(locale, "New offer", "عرض جديد")} onClose={back}>
      {note && <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">{note}</p>}
      <div className="relative min-w-0">
        <PhotoPicker ctx={ctx} slot="offer" look="wide" label={pick(locale, "Offer photo", "صورة العرض")} image={image} alt={editing.title}
          onChange={(next) => set({ imageAssetId: next.mediaAssetId, imageType: next.mediaContentType === "image/webp" || next.mediaContentType === "image/avif" ? next.mediaContentType : undefined })} />
        {editing.badge !== "sticker" && <span className="pointer-events-none absolute end-3 top-3 flex w-28 justify-end"><Sticker badge={editing.badge} words={editing.stickerText} percent={percent} locale={locale} /></span>}
      </div>
      {editing.imageAssetId && first?.imageAssetId && <Button type="button" variant="link" className="-mt-3 h-auto min-h-11 justify-self-start px-0 underline" onClick={() => set({ imageAssetId: undefined, imageType: undefined })}>{pick(locale, "Use the first item's photo", "استخدم صورة أول صنف")}</Button>}
      <div className="grid min-w-0">
        <p dir="auto" className="break-words text-xl font-semibold">{title || pick(locale, "Name your offer", "سمِّ العرض")}</p>
        <div className="flex items-start justify-between gap-3">
          <p dir="auto" className="min-w-0 break-words pt-3 text-sm text-muted-foreground">{[names, ...extras.map((line) => `+\u00a0${line}`)].filter(Boolean).join(pick(locale, ", ", "، "))}</p>
          <Button type="button" variant="ghost" size="touch" data-help="offers.more" className="shrink-0 font-semibold" aria-label={pick(locale, "Edit name and more", "عدّل الاسم والمزيد")} onClick={() => setView({ name: "more" })}>{pick(locale, "Edit", "تعديل")}<Next aria-hidden="true" /></Button>
        </div>
        {description && <p dir="auto" className="break-words text-sm">{description}</p>}
      </div>
      <div className="grid gap-1.5">
        <div data-help="field.bundle-price" className="flex min-w-0 items-center gap-3">
          {before !== null && <s className="shrink-0 text-lg text-muted-foreground tabular-nums">{money(before)}</s>}
          <label className={cn("flex min-h-14 min-w-0 flex-1 items-center gap-2 rounded-xl border-2 px-3 text-2xl focus-within:ring-3 focus-within:ring-ring/50", priceError ? "border-destructive" : "border-foreground")}>
            <Input id="bundle-price" inputMode="decimal" autoComplete="off" value={editing.price} aria-label={pick(locale, `Offer price (${unit})`, `سعر العرض (${unit})`)} aria-invalid={Boolean(priceError)}
              placeholder={pick(locale, "Offer price", "سعر العرض")} className="h-12 min-w-0 flex-1 border-0 bg-transparent px-0 text-2xl font-bold tabular-nums shadow-none placeholder:text-base placeholder:font-normal focus-visible:ring-0 md:text-2xl" onChange={(event) => set({ price: plainDigits(event.target.value) })} />
            <span className="shrink-0 text-sm text-muted-foreground">{unit}</span>
          </label>
        </div>
        {priceError ? <p role="alert" className="text-sm text-destructive">{priceError}</p>
          : typeof price !== "number" ? sum !== null && <p className="text-sm text-muted-foreground">{pick(locale, `Bought one by one: ${money(sum)} ${unit}`, `شراؤها منفصلة: ${money(sum)} ${unit}`)}</p>
          : before !== null && before > price ? <p className={cn("text-sm font-medium", TONE_TEXT.good)}>{pick(locale, `Customers save ${money(before - price)} ${unit}`, `يوفّر العميل ${money(before - price)} ${unit}`)}</p>
          : sum !== null && (price < sum ? <p className="text-sm text-muted-foreground">{pick(locale, `Bought one by one: ${money(sum)} ${unit}`, `شراؤها منفصلة: ${money(sum)} ${unit}`)}</p>
            : <p role="status" className={cn("text-sm", TONE_TEXT.watch)}>{pick(locale, `No saving: bought one by one they cost ${money(sum)} ${unit}.`, `بلا توفير: سعرها منفصلة ${money(sum)} ${unit}.`)}</p>)}
      </div>
      <StickerRow locale={locale} badge={editing.badge} words={editing.stickerText} percent={percent} photo={image ? imageUrl(ctx, image) : ""} onBadge={sticker} />
      {editing.badge === "sticker" && <PhotoPicker ctx={ctx} slot="sticker" label={pick(locale, "Sticker image", "صورة الشارة")} image={editing.stickerAssetId ? { src: "", mediaAssetId: editing.stickerAssetId, alt: pick(locale, "Offer sticker", "شارة العرض") } : null} alt={pick(locale, "Offer sticker", "شارة العرض")} onChange={(next) => set({ stickerAssetId: next.mediaAssetId })} />}
      <QuietLine label={pick(locale, "Ends", "ينتهي")} value={endsShown} help="offers.ends" open={endsOpen} onToggle={() => setEndsOpen((open) => !open)}>
        <Input type="datetime-local" aria-label={pick(locale, "Ends", "ينتهي")} value={editing.endsAt} className="h-11" onChange={(event) => set({ endsAt: event.target.value })} />
        <p className="mt-1 text-xs text-muted-foreground">{pick(locale, `Type it in ${zone}.`, `اكتب الوقت ${zone}.`)} {saved ? pick(locale, "Empty keeps the end it has.", "فارغ يعني أن يبقى موعده كما هو.") : pick(locale, "Empty means it ends after 7 days.", "فارغ يعني أنه ينتهي بعد ٧ أيام.")}</p>
      </QuietLine>
      {editing.options.map((group) => <GroupBox key={group.id} bundle businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} currency={unit} group={group} products={products} onEdit={() => setView({ name: "group", id: group.id })} />)}
      {(limit.blocked || limit.warning) && <p role="status" className={cn("text-sm", limit.blocked ? "text-destructive" : "text-muted-foreground")}>{limit.blocked ?? limit.warning}</p>}
      <Button type="button" variant="outline" data-help="offers.add-more" className={addButton} onClick={() => setView({ name: "add" })}><Plus aria-hidden="true" />{pick(locale, "Add to this offer", "أضف لهذا العرض")}</Button>
    </SheetFrame>
    {discard || <EditorFooter locale={locale} only={pick(locale, "Save offer", "احفظ العرض")} error={null} failure={problem ? { message: problem.message } : null} canDelete={false} onCancel={back} onDone={onSave} onDelete={() => undefined} />}
  </>, back, over !== null);
  return <>{front}{over}</>;
}
