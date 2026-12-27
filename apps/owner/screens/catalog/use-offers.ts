// Owns the Products page's offers: the list read with the page, what is typed in each product's offer sheet, and saving
// or ending one with the page editor's own rules and requests (../live-editor/editors/offers-api.ts).
import { useState } from "react";
import { noteRefusedSave } from "../../access-off/store";
import { OwnerAccessError, OwnerConflictError } from "../../api";
import { ownerErrorText } from "../../error-text";
import { asError } from "../../ui";
import { choiceFrom, draftFromChoice, windowFromChoice, type OfferChoice } from "../live-editor/editors/offer-fields";
import { endOffer, listOffers, offerConflict, offerWindowFor, saveOffer, type OfferSchedule } from "../live-editor/editors/offers-api";
import { isOwnOffer, offerFor } from "./offer-view";
import type { CatalogProduct, Locale } from "./catalog-model";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

/** What an offer is to the owner: which one, what it gives and when. */
const sameOffer = (offer: OfferSchedule | null) => offer && JSON.stringify([offer.id, offer.draft, offer.startsAtUtc ?? null, offer.endsAtUtc]);

export function useOffers({ businessId, pageId, locale, timeZone, productName, saveMenu }: {
  businessId: string; pageId: string; locale: Locale; productName: (id: string) => string;
  /** The page's own time zone: the offer's times are typed and shown on that clock, as on the offer card. */
  timeZone: string;
  /** Saves what the page holds before an offer, so the offer is set on the price on screen. Answers why it could not. */
  saveMenu: () => Promise<string | null>;
}) {
  const ctx = { businessId, pageId, locale, timeZone };
  const changedElsewhere = text(locale, "Offers were changed somewhere else. Close this to see them, or save again to use yours.", "تغيّرت العروض من مكان آخر. أغلق النافذة لرؤيتها، أو احفظ مرة أخرى لتستخدم عرضك.");
  // Null: not read (no right to plan changes, or the request failed). The products still work.
  const [offers, setOffers] = useState<OfferSchedule[] | null>(null);
  const [typed, setTyped] = useState<Record<string, OfferChoice>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** For the lesson: the last Save offer, told after its sheet closed. */
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  const read = async () => {
    try { const list = await listOffers(ctx); setOffers(list); return list; }
    catch { return null; }
  };
  const stored = (product: CatalogProduct) => choiceFrom(offerFor(offers ?? [], product.id), product.priceMinor, timeZone);
  const choiceOf = (product: CatalogProduct) => typed[product.id] ?? stored(product);
  const forget = (id: string) => setTyped((now) => { const next = { ...now }; delete next[id]; return next; });

  async function save(product: CatalogProduct): Promise<void> {
    if (busy) return;
    const existing = offerFor(offers ?? [], product.id);
    const choice = choiceOf(product);
    setError("");
    try {
      if (choice.mode === "none") {
        setBusy(true); setState("saving");
        if (existing) await endOffer(ctx, existing);
      } else {
        const draft = draftFromChoice(choice, [product.id], product.priceMinor, locale)!;
        const now = new Date();
        const timing = windowFromChoice(choice, now, locale, timeZone);
        const window = offerWindowFor(existing, timing, now);
        if (Date.parse(window.endsAtUtc) <= Date.parse(window.startsAtUtc)) throw new Error(text(locale, "The offer must end after it starts and after now.", "يجب أن ينتهي العرض بعد بدايته وبعد الآن."));
        setBusy(true); setState("saving");
        // Another tab may have changed this offer since it was read. Saving over that unseen would replace it, or leave a
        // second offer stored and never published, so the offers are read once more first.
        const latest = await listOffers(ctx);
        const theirs = offerFor(latest, product.id);
        if (sameOffer(theirs) !== sameOffer(existing)) { setOffers(latest); throw new Error(changedElsewhere); }
        const conflict = offerConflict([product.id], window, latest, theirs?.id ?? null, productName, locale);
        if (conflict) throw new Error(conflict);
        const refused = await saveMenu();
        if (refused !== null) throw new Error(refused);
        await saveOffer(ctx, theirs, draft, timing);
      }
      await read();
      forget(product.id);
      setState("saved");
      setOpenId(null);
    } catch (reason) {
      // Part of it may have been stored, or another screen changed the offers: what is typed stays, over what is there now.
      await read();
      setState("failed");
      // A helper whose access was turned off may be stopped at the read just before the save: that is a refused save too,
      // and the bar below already says why (access-off/cover.tsx).
      const accessOff = reason instanceof OwnerAccessError && reason.code === "access_off";
      if (accessOff) noteRefusedSave(businessId, pageId);
      setError(accessOff ? ownerErrorText("access_off_save", "") : !(reason instanceof OwnerConflictError) ? asError(reason).message
        : reason.code === "schedule_overlap" ? text(locale, "Another offer already covers this product at these times. Change the dates, or end the other offer.", "عرض آخر يشمل هذا المنتج في هذه الأوقات. غيّر التواريخ أو أنهِ العرض الآخر.")
          : changedElsewhere);
    } finally {
      setBusy(false);
    }
  }

  return {
    offers, read, choiceOf, busy, error, openId, state,
    offerOf: (productId: string) => offerFor(offers ?? [], productId),
    /** A sheet holds something typed and not saved. */
    unsaved: (products: CatalogProduct[]) => products.some((product) => typed[product.id] !== undefined && JSON.stringify(typed[product.id]) !== JSON.stringify(stored(product))),
    open(productId: string) { setError(""); setState("idle"); setOpenId(productId); },
    type(productId: string, choice: OfferChoice) { setError(""); setTyped((now) => ({ ...now, [productId]: choice })); },
    /** Closing leaves what was typed only after a save that failed, so it is there to try again. */
    close() { if (openId && !error) forget(openId); setError(""); setOpenId(null); },
    save,
    /** A deleted product's own offer ends with it, as in the page editor. */
    async endFor(productId: string) {
      const offer = offerFor(offers ?? [], productId);
      if (offer && isOwnOffer(offer)) await endOffer(ctx, offer);
      await read();
    },
  };
}
