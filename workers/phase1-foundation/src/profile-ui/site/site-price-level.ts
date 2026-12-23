// Owns how "ج.م" sits beside a number on Arabic pages (owner, Dec 23): as tall as the digits and on their centre, on the default page
// and every template. The letters hang below the baseline and each face draws both differently, so the size and the shift come from the
// measured ink of the faces that draw the pair. catalog.js gives every written currency its .cur; this CSS does the rest.
// A new Arabic face file needs its numbers here (tests/unit/site-price-level.test.ts fails until it has them).
import { siteTemplate } from "../../domain/site-templates";

// Per face, in thousandths of the font size, at weight 400 then 600: [digit ascent, digit descent, "ج.م" ascent, "ج.م" descent]. Digits are the
// mean of 0 to 9, each measured alone (honey's figures are uneven). Canvas metrics in Chromium with the template's own size-adjust.
type Ink = readonly [regular: readonly [number, number, number, number], bold: readonly [number, number, number, number]];
const one = (digits: number, below: number, ascent: number, descent: number): Ink => [[digits, below, ascent, descent], [digits, below, ascent, descent]];

/** The body faces (site-template-body-fonts.ts); classic is the page's own Tajawal. */
export const bodyInk: Record<"classic" | "rubik" | "plex" | "alexandria" | "readex", Ink> = {
  classic: [[650, 9, 453, 375], [650, 9, 469, 375]],
  rubik: [[702, 10, 473, 219], [702, 10, 540, 236]],
  plex: [[735, 9, 443, 348], [735, 9, 474, 348]],
  alexandria: [[651, 9, 486, 343], [651, 9, 515, 357]],
  readex: [[661, 6, 392, 436], [668, 6, 421, 436]],
};
/** The Arabic heading faces, by file name before its hash: the digits of the card prices and the receipt total. */
export const headingInk: Record<string, Ink> = {
  bakesale: one(669, 9, 484, 371), bunday: [[785, 11, 413, 431], [807, 31, 431, 449]],
  cobalt: one(669, 9, 493, 329), ember: one(669, 9, 457, 363), espresso: one(669, 9, 538, 285),
  freshprep: one(627, 9, 493, 339), garden: [[665, 13, 521, 413], [683, 31, 539, 431]], grape: one(732, 25, 446, 430), honey: one(545, 69, 457, 363),
  menublue: one(627, 18, 431, 431), neon: one(669, 9, 446, 430), records: one(669, 9, 493, 339), satori: one(837, 11, 485, 377), sky: one(669, 9, 503, 336),
  softserve: one(642, 24, 484, 371), sprout: one(649, 10, 493, 329), tangerine: one(676, 6, 426, 441), velvet: one(688, 19, 538, 285),
};
/** "ج.م" is drawn this much taller than the digits at its tallest weight; the lighter weight comes out a little over the digits' own height. */
const tall = 1.13;

/** The currency's size and rise (in its own em) and the price's drop (in the digits' em), for one face of digits beside one of "ج.م".
 * Relative to the number, the currency goes down by the gap between the two ink centres: half of it moves the number down, half the
 * currency up, so the pair stays in line with the words at the other end of its row. */
export function priceLevel(digits: Ink, currency: Ink): { size: number; rise: number; drop: number } {
  const height = digits[0][0] + digits[0][1], centre = (digits[0][0] - digits[0][1]) / 2;
  const size = (tall * height) / (currency[1][2] + currency[1][3]);
  const own = (currency[0][2] - currency[0][3] + currency[1][2] - currency[1][3]) / 4;
  const gap = (centre - size * own) / 1000;
  return { size, rise: gap / size, drop: gap / 2 };
}

const em = (value: number) => `${Number(value.toFixed(3))}em`;
const vars = (digits: Ink, currency: Ink) => {
  const level = priceLevel(digits, currency);
  return `--cur-size:${em(level.size)};--cur-top:${em(-level.rise)};--price-drop:${em(level.drop)}`;
};
// The prices whose own text the heading face draws (site-template-css.ts); every other number is the body face's, rolling ones too.
const headingPrices = ".product-price,.deal-prices,.offer-price,.deal-price,.flip-price,.cf-total strong";
// Every element that holds a price on its own: it drops by --price-drop. A price inside a sentence only has its currency raised.
const prices = ".product-price:not(.deal-now),.deal-prices,.offer-price,.deal-price,.flip-price,.sheet-price,.sheet-total-value,"
  + ".cart-price,.cart-sum-price,.cart-sum-total>span:last-child,.sel-price,.cf-amt,.cf-sums dd,.cf-sum strong";

/** The `<style>` of an Arabic page whose prices show "ج.م", placed after site.css; empty for any other page. */
export function sitePriceStyle(templateId: string | null | undefined, currency: string): string {
  if (currency !== "ج.م") return "";
  const template = siteTemplate(templateId);
  const body = bodyInk[template.body ?? "classic"];
  const heading = template.arabic && !template.arabicPlain ? headingInk[template.arabic.file.split("-arabic")[0]!] : undefined;
  return `<style>html[dir=rtl]{${vars(body, body)}}`
    + (heading ? `html[dir=rtl] :is(${headingPrices}){${vars(heading, body)}}` : "")
    + "html[dir=rtl] .cur{font-size:var(--cur-size);line-height:0;position:relative;top:var(--cur-top)}"
    + `html[dir=rtl] :is(${prices}){translate:0 var(--price-drop)}`
    // catalog.js's wrapper keeps the face of the words around it; the discounts in the summary take the body face, as the amounts above them.
    + "html[dir=rtl] .amt{font-family:inherit!important}html[dir=rtl] .cart-sum-deals .amt{font-family:var(--font-arabic)!important}</style>";
}
