// Owns how the quick-actions step's contact ways live in the profile-view draft, with no new fields, in the shape of the demo pages
// (one Call, one WhatsApp): the phone number is `contact.phone` and the WhatsApp number `contact.whatsapp` (the page's Call and WhatsApp
// buttons, and every WhatsApp "Book now" that has no number of its own); InstaPay links (only `ipn.eg` and `instapay.com.eg` addresses, `isInstapayAddress`) and the social and other links are `socialLinks`
// tiles (https links, told apart by their address and icon; Instagram, TikTok and Facebook get their icon and the @name from the address);
// the Vodafone Cash number is `vodafoneCash`; InstaPay and Vodafone Cash also add their chip to `payments`; the Wi-Fi name and password
// are the page's `wifi` (the page's Wi-Fi button, with the QR drawn in the owner's browser). A `tel:` or wa.me tile an earlier edit
// left in `socialLinks` is kept as it is. Pure: no DOM, no network.
import type { ProfileLink, ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";

export type QuickActions = {
  /** The page's phone number: `contact.phone`. */
  phone: string;
  /** The WhatsApp number: `contact.whatsapp`. */
  whatsapp: string;
  instapay: string[]; vodafone: string;
  links: string[];
};

const ICON = "/profile-assets/site/assets/";
const INSTAPAY_ICON = `${ICON}icon-instapay.svg`;
const PLATFORMS: ReadonlyArray<{ host: RegExp; label: string; icon: string }> = [
  { host: /instagram\.com/i, label: "Instagram", icon: `${ICON}icon-instagram.svg` },
  { host: /facebook\.com|fb\.com/i, label: "Facebook", icon: `${ICON}icon-facebook.svg` },
  { host: /tiktok\.com/i, label: "TikTok", icon: `${ICON}icon-tiktok.svg` },
];
const VODAFONE = /^01[0125][0-9]{8}$/;

export const isVodafoneNumber = (value: string): boolean => VODAFONE.test(value);
/** A typed link as an https address: a bare domain gets https://; anything that is not a web address is "" (not stored). */
export function webAddress(value: string): string {
  const typed = value.trim();
  if (!typed) return "";
  const full = /^https?:\/\//i.test(typed) ? typed : /^[^\s/]+\.[^\s]+$/.test(typed) ? `https://${typed}` : "";
  try { return full && /^https?:$/.test(new URL(full).protocol) ? full : ""; } catch { return ""; }
}

/** An InstaPay payment link lives on `ipn.eg` or `instapay.com.eg` (or one of their subdomains): any other address is not one (an Instagram link must never be published as InstaPay). */
export function isInstapayAddress(value: string): boolean {
  const address = webAddress(value);
  if (!address) return false;
  try { const host = new URL(address).hostname.toLowerCase(); return ["ipn.eg", "instapay.com.eg"].some((domain) => host === domain || host.endsWith(`.${domain}`)); } catch { return false; }
}

const isTel = (link: ProfileLink) => /^tel:/i.test(link.href);
const isWhatsapp = (link: ProfileLink) => /^https?:\/\/(?:wa\.me|api\.whatsapp\.com)\//i.test(link.href);
const isInstapay = (link: ProfileLink) => link.icon === INSTAPAY_ICON || link.label.toLowerCase() === "instapay";

export function readQuick(model: ProfileModel): QuickActions {
  const links = model.socialLinks;
  return {
    phone: model.contact.phone, whatsapp: model.contact.whatsapp ?? "",
    instapay: links.filter((link) => !isTel(link) && !isWhatsapp(link) && isInstapay(link)).map((link) => link.href),
    vodafone: model.vodafoneCash?.number ?? "",
    links: links.filter((link) => !isTel(link) && !isWhatsapp(link) && !isInstapay(link)).map((link) => link.href),
  };
}

/** The @name a social address carries (instagram.com/northside, tiktok.com/@northside, facebook.com/northside), or "" when it names none. */
export function handleOf(href: string): string {
  try {
    const first = new URL(href).pathname.split("/").filter(Boolean)[0] ?? "";
    const name = decodeURIComponent(first).replace(/^@/, "");
    return !name || /^(?:profile\.php|share|p|reel|reels|explore|pages|people|groups)$/i.test(name) ? "" : /facebook|fb\.com/i.test(href) ? name : `@${name}`;
  } catch { return ""; }
}

function linkLabel(href: string): { label: string; icon?: string; handle?: string } {
  const known = PLATFORMS.find((platform) => platform.host.test(href));
  if (known) return { label: known.label, icon: known.icon, ...(handleOf(href) ? { handle: handleOf(href) } : {}) };
  try { return { label: new URL(href).hostname.replace(/^www\./, "") }; } catch { return { label: href }; }
}

const withPayment = (payments: ProfileModel["payments"], alt: string, on: boolean, src: string) => {
  const others = payments.filter((payment) => payment.alt.toLowerCase() !== alt.toLowerCase());
  return on ? [...others, { src, alt }] : others;
};

/** Writes the form back. Blank rows are dropped; a web address that is not one is left out; tel: and WhatsApp tiles already on the page stay. */
export function writeQuick(model: ProfileModel, quick: QuickActions): ProfileModel {
  const kept = model.socialLinks.filter((link) => isTel(link) || isWhatsapp(link));
  const socialLinks: ProfileLink[] = [
    ...kept,
    ...quick.instapay.filter(isInstapayAddress).map(webAddress).map((href): ProfileLink => ({ label: "InstaPay", href, icon: INSTAPAY_ICON })),
    ...quick.links.map(webAddress).filter(Boolean).map((href): ProfileLink => ({ href, ...linkLabel(href) })),
  ];
  const next: ProfileModel = { ...model, contact: { ...model.contact, phone: quick.phone, whatsapp: quick.whatsapp }, socialLinks };
  const vodafone = isVodafoneNumber(quick.vodafone);
  if (vodafone) next.vodafoneCash = { number: quick.vodafone }; else delete next.vodafoneCash;
  const hasInstapay = quick.instapay.some(isInstapayAddress);
  next.payments = withPayment(withPayment(model.payments, "InstaPay", hasInstapay, `${ICON}icon-instapay.svg`), "Vodafone Cash", vodafone, `${ICON}icon-vodafone.svg`);
  return next;
}

/** What the step keeps as rows of its own: the InstaPay links, the Vodafone Cash number and the links; the phone and WhatsApp numbers are the two fields above them. */
export type QuickExtras = { instapay: string[]; vodafone: string; links: string[] };
export function readExtras(model: ProfileModel): QuickExtras {
  const { instapay, vodafone, links } = readQuick(model);
  return { instapay, vodafone, links };
}
/** Writes the rows on top of the model as it is now, so the phone and WhatsApp fields typed meanwhile are never overwritten. */
export const writeExtras = (model: ProfileModel, extras: QuickExtras): ProfileModel =>
  writeQuick(model, { ...extras, phone: model.contact.phone, whatsapp: model.contact.whatsapp ?? "" });
