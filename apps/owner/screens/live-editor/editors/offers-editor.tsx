// Owns bundle offers: the list, loading, saving one (with the check that a product is in one offer at a time) and
// ending one. Excludes the offer card and its views (offer-form.tsx), the stored shape (offer-draft.ts), per-product
// discounts (catalog-products-editor.tsx) and schedule persistence (offers-api.ts).
// An offer's draft is replaced on every save, so the full product list is always sent. A product belongs to one offer at a time.
// A save keeps the window open on the list: guests get a running offer only at the next publish, so the list says so and
// offers to show the Publish button; a later offer's card says when it starts.
import { useEffect, useRef, useState } from "react";
import { EyeOff, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { OwnerConflictError } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { pick } from "../copy";
import { loadCatalog, type CatalogState } from "./catalog-api";
import { OfferCard, offerEndsLine, offerStartsLine } from "./offer-card";
import type { EditorContext } from "./photo-picker";
import { isOneProductOffer } from "@/workers/phase1-foundation/src/domain/offer-kind";
import { offerChoicesOverLimit } from "@/workers/phase1-foundation/src/domain/offer-options";
import { endOffer, listOffers, offerConflict, offerWindowFor, readOfferPage, saveOffer, type OfferPage, type OfferSchedule } from "./offers-api";
import { followDone } from "./done-result";
import { localInputToUtc } from "@/apps/shared/schedule-time";
import { comboStart } from "./offer-combo";
import { DraftError, draftFor, formFor, type Editing } from "./offer-draft";
import { OfferForm } from "./offer-form";

// The offer's shape and checks live in offer-draft.ts; these names are what the rest of the app and the tests use.
export { OFFER_TAGS, READY_IN_LABEL, bundleDraftFrom } from "./offer-draft";
export { offerConflict };

type Props = {
  ctx: EditorContext;
  /** An offer ended: close and reload, as other editors do. */
  onSaved: () => void;
  /** An offer was saved and the window stays: reload the page behind it. */
  onChanged: () => void;
  /** Close the window and point at the editor's Publish button; absent for someone who may not publish. */
  onShowPublish?: (() => void) | undefined;
  onCancel: () => void;
  /** An offer's card was left, so nothing typed is waiting: closing the window must not ask. */
  onLeftCard?: (() => void) | undefined;
};
export function OffersEditor({ ctx, onSaved, onChanged, onShowPublish, onCancel, onLeftCard }: Props) {
  const { locale } = ctx;
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [offers, setOffers] = useState<OfferSchedule[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Why the open card's last save was refused.
  const [problem, setProblem] = useState<{ message: string; at?: DraftError["at"] | undefined } | null>(null);
  // Which card is asking before its offer ends (one at a time), and that answer's request.
  const [asking, setAsking] = useState<{ id: string; error: string | null } | null>(null);
  const [ending, setEnding] = useState(false);
  const endRequest = useRef(false);
  // Which form is open: a save that answers after the owner left it must not close the next one.
  const formOpened = useRef(0);
  const [page, setPage] = useState<OfferPage>({ neverPublished: false, timezone: "Africa/Cairo" });
  // True right after a running offer was saved, until the next change in this window.
  const [unseen, setUnseen] = useState(false);
  const unseenLine = useRef<HTMLDivElement>(null);
  // What the form opened from Sales says at the top: that it is filled in, or why it is empty.
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadCatalog(ctx), listOffers(ctx), readOfferPage(ctx)])
      .then(([value, list, facts]) => {
        if (cancelled) return;
        setCatalog(value); setOffers(list); setPage(facts);
        if (ctx.offerStart?.kind !== "combo") return;
        const start = comboStart(ctx.offerStart.items, value.products, locale);
        setEditing({ ...formFor(null, value.products), ...start.fill, autoTitle: false, autoBadge: false });
        setNote(start.note);
      })
      .catch((reason: unknown) => { if (!cancelled) setError(asError(reason).message); });
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  // The Done button that had the focus is gone: the line takes it, and is read out.
  useEffect(() => { if (unseen) unseenLine.current?.focus(); }, [unseen]);

  if (!catalog || !offers) return error ? <p role="alert" className="px-4 py-4 text-sm text-destructive">{error}</p> : <p role="status" className="px-4 py-4 text-sm text-muted-foreground">{pick(locale, "Loading offers", "جار تحميل العروض")}</p>;

  const productName = (id: string) => {
    const product = catalog.products.find((entry) => entry.id === id);
    return product ? product.title[locale] || product.title.en || product.title.ar : id;
  };
  const summary = (offer: OfferSchedule) => offer.draft.discount.type === "percent" ? `-${offer.draft.discount.value}%`
    : offer.draft.discount.type === "fixed" ? pick(locale, "Amount off", "قيمة الخصم")
    : offer.draft.productIds.length === 1 ? pick(locale, "New price", "سعر جديد") : pick(locale, "Bundle price", "سعر الحزمة");

  // An offer saved before its items asked this much (or before the limit): kept off the page, so the owner is told.
  const blocked = (offer: OfferSchedule) => {
    const { discount, productIds } = offer.draft;
    if (discount.type !== "price" || (isOneProductOffer(offer.draft) && typeof catalog.products.find((entry) => entry.id === productIds[0])?.priceMinor === "number")) return null;
    return offerChoicesOverLimit(offer.draft, catalog.products)
      ? pick(locale, "Guests can’t order it: it asks for more than 8 required choices.", "لا يستطيع العملاء طلبه: يتطلب أكثر من 8 اختيارات إلزامية.") : null;
  };

  function startEdit(offer: OfferSchedule | null) {
    formOpened.current += 1;
    setNote(null);
    setError(null);
    setProblem(null);
    setUnseen(false);
    setAsking(null);
    setEditing(formFor(offer, catalog!.products));
  }

  async function save() {
    if (!editing) return false;
    const refuse = (message: string, at?: DraftError["at"]) => { setProblem({ message, at }); return false; };
    const now = new Date();
    let draft: OfferSchedule["draft"];
    try {
      draft = draftFor(editing, catalog!.products, locale, page.pageLanguage);
    } catch (reason) {
      return refuse(asError(reason).message, reason instanceof DraftError ? reason.at : "card");
    }
    // A product can be in one offer only. Saving used to take it out of the other offer silently, which left that offer's
    // title, description and price describing items it no longer had; now the owner chooses what to change.
    // A new end is typed on the café's clock, as the card says.
    const typed = editing.endsAt ? localInputToUtc(editing.endsAt, page.timezone) : null;
    const timing = typed ? { endsAtUtc: typed } : undefined;
    const offerWindow = offerWindowFor(editing.offer, timing, now);
    const end = Date.parse(offerWindow.endsAtUtc);
    if (typed === "" || (typed && (end <= now.getTime() || end <= Date.parse(offerWindow.startsAtUtc)))) return refuse(pick(locale, "The offer must end after it starts and after now.", "يجب أن ينتهي العرض بعد بدايته وبعد الآن."));
    const conflict = offerConflict(draft.productIds, offerWindow, offers!, editing.offer?.id ?? null, productName, locale);
    if (conflict) return refuse(conflict);
    const form = formOpened.current;
    setProblem(null);
    try {
      await saveOffer(ctx, editing.offer, draft, timing);
    } catch (reason) {
      return refuse(reason instanceof OwnerConflictError
        ? pick(locale, "Offers changed in another tab. Close and open them again.", "تغيرت العروض في تبويب آخر. أغلقها وافتحها مرة أخرى.")
        : asError(reason).message);
    }
    try {
      setOffers(await listOffers(ctx));
    } catch {
      // Saved, but the list cannot be shown as it is now: close, as before.
      onSaved();
      return true;
    }
    onChanged();
    if (formOpened.current !== form) return true;
    setEditing(null);
    setUnseen(Date.parse(offerWindow.startsAtUtc) <= now.getTime());
    return true;
  }

  /** A card asks, or stops asking; not while an offer is ending. */
  function ask(id: string | null) {
    if (endRequest.current) return;
    setError(null);
    setAsking(id === null ? null : { id, error: null });
  }

  async function end(offer: OfferSchedule) {
    if (endRequest.current) return;
    endRequest.current = true;
    setEnding(true);
    setAsking({ id: offer.id, error: null });
    try {
      // The window closes once the offer has ended, so a lesson is told through the window's report.
      const request = endOffer(ctx, offer);
      followDone(request.then(() => true), "offers.end.confirm");
      await request;
      onSaved();
    } catch (reason) {
      endRequest.current = false;
      setEnding(false);
      setAsking({ id: offer.id, error: asError(reason).message });
    }
  }

  if (editing) {
    const saved = editing.offer;
    return (
      <OfferForm key={formOpened.current} ctx={ctx} products={catalog.products} offers={offers} page={page} editing={editing} setEditing={(next) => setEditing((now) => now && (typeof next === "function" ? next(now) : next))}
        note={note} problem={problem} onBack={() => { setEditing(null); setAsking(null); onLeftCard?.(); }} onSave={save} onOpen={(offer) => { startEdit(offer); onLeftCard?.(); }}
        ending={saved && <OfferCard bare locale={locale} offer={saved} name={saved.draft.title ?? ""} products="" summary=""
          asking={asking?.id === saved.id} ending={ending} error={asking?.id === saved.id ? asking.error : null}
          onAsk={() => ask(saved.id)} onKeep={() => ask(null)} onEnd={() => void end(saved)} />} />
    );
  }

  return (
    <div data-help="offers.list" className="grid gap-3 px-4 py-4">
      {!catalog.products.length && <span data-help="offers.no-products" className="sr-only" />}
      {unseen && (
        <div ref={unseenLine} tabIndex={-1} role="status" className="grid justify-items-start gap-1 outline-none">
          <p className="flex items-start gap-2 text-sm font-medium"><EyeOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span>{onShowPublish ? pick(locale, "Guests don’t see it yet. Publish when you’re ready.", "لا يراه العملاء بعد. انشر عندما تكون جاهزًا.")
            : pick(locale, "Guests don’t see it yet. Someone who can publish has to publish it.", "لا يراه العملاء بعد. يلزم أن ينشره من له صلاحية النشر.")}</span></p>
          {onShowPublish && <Button type="button" variant="link" className="ms-4 h-auto min-h-11 whitespace-normal text-start font-semibold underline" onClick={onShowPublish}>{pick(locale, "Show me the Publish button", "اعرض لي زر النشر")}</Button>}
        </div>
      )}
      {offers.length > 0 && !offers.some((offer) => offer.draft.discount.type === "price") && <span data-help="offers.none-editable" className="sr-only" />}
      {offers.length === 0 && <p data-help="offers.none" className="text-sm text-muted-foreground">{pick(locale, "No offers yet.", "لا توجد عروض بعد.")}</p>}
      {offers.map((offer) => {
        const names = offer.draft.productIds.map(productName).join(pick(locale, ", ", "، "));
        return (
          <OfferCard key={offer.id} locale={locale} offer={offer} name={(locale === "ar" && offer.draft.titleAr) || offer.draft.title || names} products={offer.draft.title ? names : ""} summary={summary(offer)}
            starts={offerStartsLine(offer, page, locale)} ends={offerEndsLine(offer, page, locale)} blocked={blocked(offer)} asking={asking?.id === offer.id} ending={ending} error={asking?.id === offer.id ? asking.error : null}
            onEdit={offer.draft.discount.type === "price" ? () => startEdit(offer) : undefined}
            onAsk={() => ask(offer.id)} onKeep={() => ask(null)} onEnd={() => void end(offer)} />
        );
      })}
      <Button type="button" variant="outline" data-help="offers.add" className="min-h-11" onClick={() => startEdit(null)}>
        <Plus aria-hidden="true" />
        {pick(locale, "Add offer", "إضافة عرض")}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end">
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>{pick(locale, "Close", "إغلاق")}</Button>
      </div>
    </div>
  );
}
