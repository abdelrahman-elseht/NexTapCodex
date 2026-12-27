// Owns the page currency in the owner editors: which currency the profile uses (profile-view `currency`, EGP when
// unset), its label per owner language, and rewriting the card prices ("60.00 EGP") when the owner picks another one.
// Excludes the allowed list and its validation (worker domain/profile-visitor-settings.ts) and how the public page shows prices.
import {
  DEFAULT_PAGE_CURRENCY,
  PAGE_CURRENCIES,
  isPageCurrency,
  type PageCurrency,
} from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { readHundredths } from "@/apps/owner/number-text";
import type { Locale } from "../copy";
import type { ProfileModel } from "../profile-model";

export const CURRENCY_CHOICES = Object.keys(PAGE_CURRENCIES) as PageCurrency[];

/** Full names for the owner's currency picker; the page itself shows only the short label. */
export const CURRENCY_NAMES: Record<PageCurrency, { en: string; ar: string }> = {
  EGP: { en: "Egyptian pound", ar: "جنيه مصري" },
  SAR: { en: "Saudi riyal", ar: "ريال سعودي" },
  AED: { en: "UAE dirham", ar: "درهم إماراتي" },
  QAR: { en: "Qatari riyal", ar: "ريال قطري" },
  USD: { en: "US dollar", ar: "دولار أمريكي" },
  EUR: { en: "Euro", ar: "يورو" },
  GBP: { en: "British pound", ar: "جنيه إسترليني" },
};

/** The profile's currency, EGP for a profile saved before the choice existed. */
export function pageCurrency(model: { currency?: unknown } | null | undefined): PageCurrency {
  const value = model?.currency;
  return isPageCurrency(value) ? value : DEFAULT_PAGE_CURRENCY;
}

/** "EGP" in English, "ج.م" in Arabic, matching what the public page shows. */
export function currencyLabel(currency: PageCurrency | undefined, locale: Locale): string {
  return PAGE_CURRENCIES[currency ?? DEFAULT_PAGE_CURRENCY][locale];
}

/** A card price is a number and a currency code: "60.00 EGP". */
const CARD_PRICE = /^(\d+(?:\.\d+)?) ([A-Z]{3})$/;

/** "60.00 EGP" to "60.00" for the numeric price input; text that is not a card price stays as it is. */
export function cardPriceAmount(price: string | undefined): string {
  const match = CARD_PRICE.exec(price ?? "");
  return match ? match[1]! : price ?? "";
}

/** The typed amount as a stored card price in the page currency; empty or not a number stores nothing. */
export function cardPrice(raw: string, currency: PageCurrency): string {
  const minor = readHundredths(raw);
  return typeof minor === "number" ? `${(minor / 100).toFixed(2)} ${currency}` : "";
}

/** Sets the profile currency and moves every card price to it. Amounts stay the same; there is no conversion. */
export function withCurrency(model: ProfileModel, currency: PageCurrency): ProfileModel {
  const services = model.services.map((service) => {
    const match = CARD_PRICE.exec(service.price ?? "");
    return match ? { ...service, price: `${match[1]} ${currency}` } : service;
  });
  return { ...model, currency, services };
}
