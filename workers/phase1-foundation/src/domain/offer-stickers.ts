// Owns the offer sticker kinds that carry text, their default English and Arabic text, and the validation of owner-edited text.
// Excludes the custom sticker image (media-slots.ts "sticker" slot), the percentage math (schedule-effects.ts) and card layout (profile-ui/site).
// The owner editor prefills from defaultOfferStickerText; the public page receives the resolved text, so the defaults live only here.

export const OFFER_STICKER_TEXT_MAX = 16;

export const OFFER_STICKER_KINDS = ["discount", "family", "limited", "new", "combo", "hot", "bestseller"] as const;
export type OfferStickerKind = (typeof OFFER_STICKER_KINDS)[number];

export type OfferStickerText = { en: string; ar: string };

const DEFAULT_TEXT: Record<OfferStickerKind, OfferStickerText> = {
  discount: { en: "OFF", ar: "خصم" },
  family: { en: "FAMILY DEAL", ar: "عرض عائلي" },
  limited: { en: "LIMITED", ar: "محدود" },
  new: { en: "NEW", ar: "جديد" },
  combo: { en: "COMBO", ar: "كومبو" },
  hot: { en: "HOT DEAL", ar: "عرض ساخن" },
  bestseller: { en: "BEST SELLER", ar: "الأكثر مبيعًا" },
};

export function isOfferStickerKind(value: unknown): value is OfferStickerKind {
  return typeof value === "string" && (OFFER_STICKER_KINDS as readonly string[]).includes(value);
}

export function defaultOfferStickerText(kind: OfferStickerKind): OfferStickerText {
  return { ...DEFAULT_TEXT[kind] };
}

/** Reads owner-entered sticker text: both languages, trimmed, non-empty, and at most OFFER_STICKER_TEXT_MAX characters. Returns null when invalid. */
export function parseOfferStickerText(value: unknown): OfferStickerText | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const en = typeof record.en === "string" ? record.en.trim() : "";
  const ar = typeof record.ar === "string" ? record.ar.trim() : "";
  if (!en || !ar || en.length > OFFER_STICKER_TEXT_MAX || ar.length > OFFER_STICKER_TEXT_MAX) return null;
  return { en, ar };
}

/** The text a card's sticker shows: the stored text when valid, else the kind's default. No badge, or the custom image kind, uses the discount default ("OFF"); a custom sticker image replaces the text at render time. */
export function offerStickerTextFor(badge: string | null | undefined, stored?: unknown): OfferStickerText {
  const kind = isOfferStickerKind(badge) ? badge : "discount";
  return parseOfferStickerText(stored) ?? defaultOfferStickerText(kind);
}
