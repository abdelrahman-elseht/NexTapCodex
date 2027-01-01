// Owns reading a new item's name and price from free text, by the text model after the guard passed: the written price wins over the model's
// reading of it, and the other language's name is asked of the model when one is missing. Excludes what is still asked and the write (actions.ts).
import { ModelUnavailableError, type NewItemDraft, type TextModel } from "./models";
import { onePriceMinor } from "./numbers";

export async function newItemFromText(model: TextModel, text: string): Promise<NewItemDraft> {
  let extracted = null;
  try { extracted = await model.extractNewItem(text); } catch (error) {
    if (!(error instanceof ModelUnavailableError)) throw error;
  }
  const clean = (value: string | undefined) => value?.replace(/\s+/g, " ").trim().slice(0, 120) || undefined;
  const newItem = { ...(clean(extracted?.nameAr) ? { nameAr: clean(extracted?.nameAr)! } : {}), ...(clean(extracted?.nameEn) ? { nameEn: clean(extracted?.nameEn)! } : {}),
    ...(extracted?.priceMinor !== undefined && Number.isSafeInteger(extracted.priceMinor) && extracted.priceMinor > 0 ? { priceMinor: extracted.priceMinor } : {}) };
  // The price written in the text wins over the model's reading of it.
  const typed = onePriceMinor(text);
  if (typed !== null) newItem.priceMinor = typed;
  const missing = newItem.nameAr ? "en" : newItem.nameEn ? "ar" : null;
  if (missing) {
    try {
      const translated = clean(await model.translateName((newItem.nameAr ?? newItem.nameEn)!, missing) ?? undefined);
      if (translated) Object.assign(newItem, missing === "ar" ? { nameAr: translated } : { nameEn: translated });
    } catch (error) {
      if (!(error instanceof ModelUnavailableError)) throw error;
    }
  }
  return newItem;
}
