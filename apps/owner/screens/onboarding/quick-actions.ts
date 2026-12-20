// Owns how the quick-actions step's contact ways live in the profile-view draft, with no new fields: the first mobile number is
// `contact.phone` and the main WhatsApp number `contact.whatsapp` (the page's Call and WhatsApp buttons, and every WhatsApp "Book now"
// that has no number of its own); more mobile numbers, the landline, more WhatsApp numbers, InstaPay links and any other link are
// `socialLinks` tiles (`tel:`, wa.me and https links, told apart by their address and icon); the Vodafone Cash number is
// `vodafoneCash`; InstaPay and Vodafone Cash also add their chip to `payments`. Pure: no DOM, no network.
import { whatsappPhone } from "@/workers/phase1-foundation/src/domain/profile-cta";
import type { ProfileLink, ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";

export type QuickActions = {
  /** The first one is the page's phone number; the rest are tiles. */
  mobiles: string[]; landlines: string[];
  /** The main WhatsApp number: `contact.whatsapp`. */
  whatsapp: string; extraWhatsapp: string[];
  instapay: string[]; vodafone: string;
  links: string[];
};

const ICON = "/profile-assets/site/assets/";
const CALL_ICON = `${ICON}icon-call.svg`, WHATSAPP_ICON = `${ICON}icon-whatsapp.svg`, INSTAPAY_ICON = `${ICON}icon-instapay.svg`;
const LANDLINE_LABELS = ["Landline", "أرضي"];
const PLATFORMS: ReadonlyArray<{ host: RegExp; label: string; icon: string }> = [
  { host: /instagram\.com/i, label: "Instagram", icon: `${ICON}icon-instagram.svg` },
  { host: /facebook\.com|fb\.com/i, label: "Facebook", icon: `${ICON}icon-facebook.svg` },
  { host: /tiktok\.com/i, label: "TikTok", icon: `${ICON}icon-tiktok.svg` },
];
const VODAFONE = /^01[0125][0-9]{8}$/;

const text = (value: unknown): string => (typeof value === "string" ? value : "");
/** Digits (and a leading +) of a typed number, so spaces and dashes never reach a `tel:` address. */
export const digitsOf = (value: string): string => { const trimmed = value.trim(); return (trimmed.startsWith("+") ? "+" : "") + trimmed.replace(/\D/g, ""); };
export const isVodafoneNumber = (value: string): boolean => VODAFONE.test(value);
/** A typed link as an https address: a bare domain gets https://; anything that is not a web address is "" (not stored). */
export function webAddress(value: string): string {
  const typed = value.trim();
  if (!typed) return "";
  const full = /^https?:\/\//i.test(typed) ? typed : /^[^\s/]+\.[^\s]+$/.test(typed) ? `https://${typed}` : "";
  try { return full && /^https?:$/.test(new URL(full).protocol) ? full : ""; } catch { return ""; }
}

const isTel = (link: ProfileLink) => /^tel:/i.test(link.href);
const isWhatsapp = (link: ProfileLink) => /^https?:\/\/(?:wa\.me|api\.whatsapp\.com)\//i.test(link.href);
const isInstapay = (link: ProfileLink) => link.icon === INSTAPAY_ICON || link.label.toLowerCase() === "instapay";
const numberOfTel = (link: ProfileLink) => link.handle?.trim() || link.href.replace(/^tel:/i, "");
const numberOfWhatsapp = (link: ProfileLink) => link.handle?.trim() || /(\d{6,15})/.exec(link.href)?.[1] || "";

export function readQuick(model: ProfileModel): QuickActions {
  const links = model.socialLinks;
  const tels = links.filter(isTel);
  return {
    mobiles: [model.contact.phone, ...tels.filter((link) => !LANDLINE_LABELS.includes(link.label)).map(numberOfTel)],
    landlines: tels.filter((link) => LANDLINE_LABELS.includes(link.label)).map(numberOfTel),
    whatsapp: model.contact.whatsapp ?? "", extraWhatsapp: links.filter(isWhatsapp).map(numberOfWhatsapp),
    instapay: links.filter((link) => !isTel(link) && !isWhatsapp(link) && isInstapay(link)).map((link) => link.href),
    vodafone: model.vodafoneCash?.number ?? "",
    links: links.filter((link) => !isTel(link) && !isWhatsapp(link) && !isInstapay(link)).map((link) => link.href),
  };
}

function linkLabel(href: string): { label: string; icon?: string } {
  const known = PLATFORMS.find((platform) => platform.host.test(href));
  if (known) return { label: known.label, icon: known.icon };
  try { return { label: new URL(href).hostname.replace(/^www\./, "") }; } catch { return { label: href }; }
}

const withPayment = (payments: ProfileModel["payments"], alt: string, on: boolean, src: string) => {
  const others = payments.filter((payment) => payment.alt.toLowerCase() !== alt.toLowerCase());
  return on ? [...others, { src, alt }] : others;
};

/** Writes the form back. Blank rows are dropped; a number that cannot be a link (no digits) or a web address that is not one is left out. */
export function writeQuick(model: ProfileModel, quick: QuickActions): ProfileModel {
  const arabic = model.language === "ar";
  const tel = (number: string, label: string): ProfileLink[] => { const value = digitsOf(number); return /\d{6}/.test(value) ? [{ label, href: `tel:${value}`, icon: CALL_ICON, handle: number.trim() }] : []; };
  const whatsapp = (number: string): ProfileLink[] => { const phone = whatsappPhone(digitsOf(number)); return phone ? [{ label: arabic ? "واتساب" : "WhatsApp", href: `https://wa.me/${phone}`, icon: WHATSAPP_ICON, handle: number.trim() }] : []; };
  const socialLinks: ProfileLink[] = [
    ...quick.mobiles.slice(1).flatMap((number) => tel(number, arabic ? "تليفون" : "Phone")),
    ...quick.landlines.flatMap((number) => tel(number, arabic ? "أرضي" : "Landline")),
    ...quick.extraWhatsapp.flatMap(whatsapp),
    ...quick.instapay.map(webAddress).filter(Boolean).map((href): ProfileLink => ({ label: "InstaPay", href, icon: INSTAPAY_ICON })),
    ...quick.links.map(webAddress).filter(Boolean).map((href): ProfileLink => ({ href, ...linkLabel(href) })),
  ];
  const next: ProfileModel = { ...model, contact: { ...model.contact, phone: quick.mobiles[0] ?? "", whatsapp: quick.whatsapp }, socialLinks };
  const vodafone = isVodafoneNumber(quick.vodafone);
  if (vodafone) next.vodafoneCash = { number: quick.vodafone }; else delete next.vodafoneCash;
  const hasInstapay = quick.instapay.some((value) => webAddress(value));
  next.payments = withPayment(withPayment(model.payments, "InstaPay", hasInstapay, `${ICON}icon-instapay.svg`), "Vodafone Cash", vodafone, `${ICON}icon-vodafone.svg`);
  return next;
}

/** What the step keeps as rows of its own: everything but the first mobile and the main WhatsApp number, which are the two fields above the rows. */
export type QuickExtras = { mobiles: string[]; landlines: string[]; extraWhatsapp: string[]; instapay: string[]; vodafone: string; links: string[] };
export function readExtras(model: ProfileModel): QuickExtras {
  const { mobiles, landlines, extraWhatsapp, instapay, vodafone, links } = readQuick(model);
  return { mobiles: mobiles.slice(1), landlines, extraWhatsapp, instapay, vodafone, links };
}
/** Writes the rows on top of the model as it is now, so the phone and WhatsApp fields typed meanwhile are never overwritten. */
export const writeExtras = (model: ProfileModel, extras: QuickExtras): ProfileModel =>
  writeQuick(model, { ...extras, mobiles: [model.contact.phone, ...extras.mobiles], whatsapp: model.contact.whatsapp ?? "" });
