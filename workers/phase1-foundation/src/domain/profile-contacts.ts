// Owns the page's numbers and links (profile-view `contactEntries`): every kind, its names, the three places it can show
// (buttons, saved contact, bottom of the page), the address a tap opens, and their validation. The older fields stay the
// first of each kind (`contact.phone`, `contact.whatsapp`, `actions.directions`, `actions.reviews`, `vodafoneCash`, plus
// `socialLinks` and `payments`), so every reader of those keeps working and a change made through them is taken in.
// A page with no list yet is read from those fields and shows what it always showed. No migration: all of it is JSON.
// Excludes drawing (profile-ui/site), the saved contact's text (profile-ui/site/site-saved-contact.ts) and the owner screens.
import { DomainError } from "./errors";
import { ctaPhone, whatsappPhone } from "./profile-cta";
import { socialPlatform } from "./profile-tracking-platform";

export const CONTACT_GROUPS = [
  { id: "call", en: "Call and message", ar: "الاتصال والرسائل", kinds: ["mobile", "landline", "whatsapp", "telegram", "messenger", "sms", "email"] },
  { id: "social", en: "Social", ar: "التواصل الاجتماعي", kinds: ["instagram", "facebook", "tiktok", "youtube", "snapchat", "x", "linkedin", "threads", "pinterest"] },
  { id: "work", en: "Work", ar: "العمل", kinds: ["website", "github", "behance", "dribbble"] },
  { id: "places", en: "Places and more", ar: "الأماكن وغيرها", kinds: ["location", "google-reviews", "menu", "link"] },
  { id: "payment", en: "Payment", ar: "الدفع", kinds: ["instapay", "vodafone-cash", "orange-cash", "bank", "paypal"] },
] as const;

export type ContactKind = typeof CONTACT_GROUPS[number]["kinds"][number];
export const CONTACT_KINDS: readonly ContactKind[] = CONTACT_GROUPS.flatMap((group) => [...group.kinds] as ContactKind[]);

const NAMES: Record<ContactKind, [en: string, ar: string]> = {
  mobile: ["Mobile", "موبايل"], landline: ["Landline", "أرضي"], whatsapp: ["WhatsApp", "واتساب"], telegram: ["Telegram", "تيليجرام"],
  messenger: ["Messenger", "ماسنجر"], sms: ["SMS", "رسالة"], email: ["Email", "البريد"], instagram: ["Instagram", "إنستجرام"],
  facebook: ["Facebook", "فيسبوك"], tiktok: ["TikTok", "تيك توك"], youtube: ["YouTube", "يوتيوب"], snapchat: ["Snapchat", "سناب شات"],
  x: ["X", "X"], linkedin: ["LinkedIn", "لينكدإن"], threads: ["Threads", "ثريدز"], pinterest: ["Pinterest", "بنترست"],
  website: ["Website", "الموقع"], github: ["GitHub", "GitHub"], behance: ["Behance", "Behance"], dribbble: ["Dribbble", "Dribbble"],
  location: ["Location", "المكان"], "google-reviews": ["Google reviews", "تقييمات جوجل"], menu: ["Menu", "المنيو"], link: ["Other link", "رابط آخر"],
  instapay: ["InstaPay", "إنستاباي"], "vodafone-cash": ["Vodafone Cash", "فودافون كاش"], "orange-cash": ["Orange Cash", "أورنج كاش"],
  bank: ["Bank", "بنك"], paypal: ["PayPal", "PayPal"],
};

export const kindName = (kind: ContactKind, language: "en" | "ar"): string => NAMES[kind][language === "ar" ? 1 : 0];

/** The longest own name of an entry: a button on a 390px page holds about this much of it. */
export const MAX_CONTACT_NAME = 18;
export const MAX_CONTACT_VALUE = 500;
export const MAX_CONTACT_ENTRIES = 60;

export interface ContactEntry {
  id: string;
  kind: ContactKind;
  /** A number, an email address, or a full link, as the kind needs. */
  value: string;
  /** The owner's own name for it: "Delivery", "Branch 2". */
  name?: string | undefined;
  /** The account name on a social links card, such as "@northside". */
  handle?: string | undefined;
  buttons: boolean;
  contact: boolean;
  footer: boolean;
  i18n?: Partial<Record<"en" | "ar", { name?: string | undefined; handle?: string | undefined }>> | undefined;
}

const PAYMENT_KINDS: ReadonlySet<string> = new Set(CONTACT_GROUPS[4].kinds);
/** Kinds the "Social links" part of the page shows while they are not buttons. */
const LINK_KINDS: ReadonlySet<string> = new Set(["telegram", "messenger", "menu", "link", ...CONTACT_GROUPS[1].kinds, ...CONTACT_GROUPS[2].kinds]);
export const isPaymentKind = (kind: string): boolean => PAYMENT_KINDS.has(kind);
export const isLinkKind = (kind: string): boolean => LINK_KINDS.has(kind);

type Loose = Record<string, unknown>;
const isRecord = (value: unknown): value is Loose => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const record = (value: unknown): Loose => (isRecord(value) ? value : {});
const list = (value: unknown): Loose[] => (Array.isArray(value) ? value.filter(isRecord) : []);
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const WA_LINK = /^https:\/\/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=)\+?(\d+)\/?$/;

/** The number a wa.me link stands for as owners type it (01x for Egypt); any other text as it is. */
export function localWhatsapp(value: string): string {
  const digits = WA_LINK.exec(value.trim())?.[1];
  if (!digits) return value.trim() === "https://wa.me/" ? "" : value.trim();
  return /^201\d{9}$/.test(digits) ? `0${digits.slice(2)}` : `+${digits}`;
}

/** What a tap on the entry opens; "" when it has nowhere to go. */
export function contactHref(entry: Pick<ContactEntry, "kind" | "value">): string {
  const value = entry.value.trim();
  if (!value) return "";
  const phone = ctaPhone(value);
  if (entry.kind === "mobile" || entry.kind === "landline") return `tel:${phone ?? value}`;
  if (entry.kind === "sms") return `sms:${phone ?? value}`;
  if (entry.kind === "whatsapp") {
    if (/^https?:\/\//i.test(value)) return value;
    const digits = whatsappPhone(value);
    return digits ? `https://wa.me/${digits}` : "";
  }
  if (entry.kind === "email") return /^mailto:/i.test(value) ? value : `mailto:${value}`;
  return value;
}

/** The tap counter's action for a button (domain/profile-tracking.ts). */
export function contactAction(entry: Pick<ContactEntry, "kind" | "value">): string {
  if (entry.kind === "mobile" || entry.kind === "landline" || entry.kind === "sms") return "phone";
  if (entry.kind === "whatsapp") return "whatsapp";
  if (entry.kind === "location") return "directions";
  if (entry.kind === "google-reviews") return "reviews";
  return `social:${socialPlatform({ href: contactHref(entry), icon: entry.kind })}`;
}

const fresh = (id: string, kind: ContactKind, value: string, flags: Partial<Pick<ContactEntry, "buttons" | "contact" | "footer">> = {}): ContactEntry =>
  ({ id, kind, value, buttons: true, contact: true, footer: false, ...flags });

/** A new entry: on the buttons and in the saved contact without asking. A payment only shows under Payment options. */
export function newContactEntry(kind: ContactKind, value: string, id = `c-${crypto.randomUUID().slice(0, 8)}`): ContactEntry {
  return fresh(id, kind, value, isPaymentKind(kind) ? { buttons: false, contact: false } : {});
}

/** The kind of a link that was saved as a social link. Only kinds the Social links part shows, so none drops off it. */
function linkKind(href: string, label: string, icon: string): ContactKind {
  if (!/^https?:/i.test(href)) return "link";
  const platform = socialPlatform({ href, icon: `${label} ${icon}` });
  return platform === "other" ? "link" : platform;
}

function socialEntry(link: Loose, id: string): ContactEntry {
  const href = text(link.href);
  const label = text(link.label);
  const kind = linkKind(href, label, text(link.icon));
  const handle = text(link.handle);
  const own = label && label.toLowerCase() !== NAMES[kind][0].toLowerCase() ? label.slice(0, MAX_CONTACT_NAME) : "";
  const i18n = isRecord(link.i18n) ? Object.fromEntries(Object.entries(link.i18n).map(([language, texts]) => {
    const words = record(texts);
    return [language, { ...(words.label ? { name: text(words.label) } : {}), ...(words.handle ? { handle: text(words.handle) } : {}) }];
  })) : undefined;
  return { ...fresh(id, kind, href, { buttons: false, contact: false, footer: true }), ...(own ? { name: own } : {}), ...(handle ? { handle } : {}), ...(i18n ? { i18n } : {}) };
}

const paymentKindOf = (alt: string): ContactKind | null =>
  /^\s*(instapay|إنستاباي)\s*$/i.test(alt) ? "instapay" : /^\s*(vodafone cash|فودافون كاش)\s*$/i.test(alt) ? "vodafone-cash" : null;

/** The list a page saved before there was one: exactly what its buttons, contact, footer and payments showed. */
function derived(profile: Loose): ContactEntry[] {
  const contact = record(profile.contact);
  const actions = record(profile.actions);
  const entries: ContactEntry[] = [];
  if (text(contact.phone)) entries.push(fresh("phone", "mobile", text(contact.phone)));
  if (text(contact.whatsapp)) entries.push(fresh("whatsapp", "whatsapp", localWhatsapp(text(contact.whatsapp)), { contact: false }));
  // The Directions button has always been on the page, with or without a link.
  entries.push(fresh("directions", "location", text(actions.directions), { contact: false }));
  if (text(actions.reviews)) entries.push(fresh("reviews", "google-reviews", text(actions.reviews), { contact: false }));
  list(profile.socialLinks).forEach((link, index) => entries.push(socialEntry(link, `social-${index}`)));
  list(profile.payments).forEach((payment, index) => {
    const kind = paymentKindOf(text(payment.alt));
    if (!kind) return;
    const value = kind === "vodafone-cash" ? text(record(profile.vodafoneCash).number) : "";
    entries.push(fresh(`pay-${index}`, kind, value, { buttons: false, contact: false }));
  });
  return entries;
}

/** Makes the first entry of a kind say what the older field says, since something else may have written only the field. */
function takeIn(entries: ContactEntry[], kind: ContactKind, value: string, same: (entry: string, field: string) => boolean): ContactEntry[] {
  const index = entries.findIndex((entry) => entry.kind === kind);
  const current = index < 0 ? "" : entries[index]!.value.trim();
  if (same(current, value)) return entries;
  if (!value) return entries.filter((_, position) => position !== index);
  if (index < 0) return [newContactEntry(kind, value, `c-${kind}`), ...entries];
  return entries.map((entry, position) => (position === index ? { ...entry, value } : entry));
}

const exact = (entry: string, field: string) => entry === field;

/** Every number and link of the page, in the owner's order. */
export function contactEntries(profile: unknown): ContactEntry[] {
  const source = record(profile);
  if (!Array.isArray(source.contactEntries)) return derived(source);
  const contact = record(source.contact);
  const actions = record(source.actions);
  let entries = list(source.contactEntries).filter((entry) => CONTACT_KINDS.includes(entry.kind as ContactKind))
    .map((entry) => ({ ...entry, value: typeof entry.value === "string" ? entry.value : "" }) as unknown as ContactEntry);
  entries = takeIn(entries, "mobile", text(contact.phone), exact);
  entries = takeIn(entries, "whatsapp", localWhatsapp(text(contact.whatsapp)), (entry, field) => contactHref({ kind: "whatsapp", value: entry }) === contactHref({ kind: "whatsapp", value: field }));
  entries = takeIn(entries, "location", text(actions.directions), exact);
  entries = takeIn(entries, "google-reviews", text(actions.reviews), exact);
  const links = list(source.socialLinks).filter((link) => text(link.href));
  const hrefs = new Set(links.map((link) => text(link.href)));
  const known = new Set(entries.filter((entry) => isLinkKind(entry.kind)).map((entry) => contactHref(entry)));
  entries = entries.filter((entry) => !isLinkKind(entry.kind) || !entry.value.trim() || hrefs.has(contactHref(entry)));
  links.forEach((link, index) => { if (!known.has(text(link.href))) entries.push({ ...socialEntry(link, `c-social-${index}`), buttons: false }); });
  const chips = new Set(list(source.payments).map((payment) => paymentKindOf(text(payment.alt))));
  for (const kind of ["instapay", "vodafone-cash"] as const) {
    if (!chips.has(kind)) entries = entries.filter((entry) => entry.kind !== kind);
    else if (!entries.some((entry) => entry.kind === kind)) entries.push(newContactEntry(kind, "", `c-${kind}`));
  }
  const wallet = text(record(source.vodafoneCash).number);
  return wallet ? takeIn(entries, "vodafone-cash", wallet, exact) : entries;
}

/** True once the owner's list is saved; before that the page reads its older fields. */
export const hasContactList = (profile: unknown): boolean => Array.isArray(record(profile).contactEntries);

const SOCIAL_ICON_FILES: Partial<Record<ContactKind, string>> = {
  instagram: "/profile-assets/site/assets/icon-instagram.svg",
  facebook: "/profile-assets/site/assets/icon-facebook.svg",
  tiktok: "/profile-assets/site/assets/icon-tiktok.svg",
};

function socialLinkOf(entry: ContactEntry) {
  const i18n = entry.i18n && Object.fromEntries(Object.entries(entry.i18n).map(([language, words]) =>
    [language, { ...(words?.name ? { label: words.name } : {}), ...(words?.handle ? { handle: words.handle } : {}) }]));
  const icon = SOCIAL_ICON_FILES[entry.kind];
  return { label: entry.name?.trim() || NAMES[entry.kind][0], href: contactHref(entry), ...(icon ? { icon } : {}), ...(entry.handle?.trim() ? { handle: entry.handle.trim() } : {}), ...(i18n ? { i18n } : {}) };
}

/** The profile with this list saved and the older fields set to the first of each. */
export function withContactEntries<T extends object>(profile: T, entries: ContactEntry[]): T {
  const source = profile as Loose;
  const first = (kind: ContactKind) => entries.find((entry) => entry.kind === kind)?.value.trim() ?? "";
  const whatsapp = first("whatsapp");
  const contact: Loose = { ...record(source.contact), phone: first("mobile") };
  if (whatsapp) contact.whatsapp = contactHref({ kind: "whatsapp", value: whatsapp }); else delete contact.whatsapp;
  const wallet = first("vodafone-cash");
  const chip = (kind: ContactKind, alt: string, file: string) => (entries.some((entry) => entry.kind === kind) ? [{ src: `/profile-assets/site/assets/${file}`, alt }] : []);
  const next: Loose = {
    ...source,
    contactEntries: entries,
    contact,
    actions: { ...record(source.actions), directions: first("location"), reviews: first("google-reviews") },
    socialLinks: entries.filter((entry) => isLinkKind(entry.kind) && entry.value.trim()).map(socialLinkOf),
    payments: [...chip("instapay", "InstaPay", "icon-instapay.svg"), ...chip("vodafone-cash", "Vodafone Cash", "icon-vodafone.svg"),
      ...list(source.payments).filter((payment) => !paymentKindOf(text(payment.alt)))],
  };
  if (/^01[0125]\d{8}$/.test(wallet)) next.vodafoneCash = { number: wallet }; else delete next.vodafoneCash;
  return next as T;
}

/** A collaborator's save keeps the owner's payments: where guests send money is the owner's alone. */
export function withStoredPayments(content: Loose, stored: Loose): Loose {
  if (!Array.isArray(content.contactEntries) && !Array.isArray(stored.contactEntries)) return content;
  const next: Loose = { ...content };
  if (Array.isArray(content.contactEntries)) {
    next.contactEntries = [...list(content.contactEntries).filter((entry) => !isPaymentKind(String(entry.kind))),
      ...contactEntries(stored).filter((entry) => isPaymentKind(entry.kind))];
  }
  if ("payments" in stored) next.payments = stored.payments; else delete next.payments;
  return next;
}

export const MAX_FOOTER_TEXT = 80;
export const MAX_CONTACT_NOTE = 300;

/** Shape checks for a draft save. 422 `invalid_profile_contacts`. */
export function validateProfileContacts(content: unknown): void {
  if (!isRecord(content)) return;
  const fail = (): never => { throw new DomainError("invalid_profile_contacts", 422); };
  const short = (value: unknown, max: number) => value === undefined || (typeof value === "string" && value.length <= max);
  if (!short(content.footerText, MAX_FOOTER_TEXT)) fail();
  const saved = content.savedContact;
  if (saved !== undefined) {
    if (!isRecord(saved) || !short(saved.note, MAX_CONTACT_NOTE)) fail();
    for (const key of ["hours", "description"] as const) if (record(saved)[key] !== undefined && typeof record(saved)[key] !== "boolean") fail();
  }
  if (content.contactEntries === undefined) return;
  if (!Array.isArray(content.contactEntries) || content.contactEntries.length > MAX_CONTACT_ENTRIES) fail();
  const ids = new Set<string>();
  for (const entry of content.contactEntries as unknown[]) {
    if (!isRecord(entry)) fail();
    const item = entry as Loose;
    if (typeof item.id !== "string" || !item.id || item.id.length > 40 || ids.has(item.id)) fail();
    ids.add(item.id as string);
    if (!CONTACT_KINDS.includes(item.kind as ContactKind) || typeof item.value !== "string" || item.value.length > MAX_CONTACT_VALUE) fail();
    if (!short(item.name, MAX_CONTACT_NAME) || !short(item.handle, 60)) fail();
    if ([item.buttons, item.contact, item.footer].some((flag) => typeof flag !== "boolean")) fail();
    // Money goes to this number: the same rule as the Vodafone Cash number always had.
    if ((item.kind === "vodafone-cash" || item.kind === "orange-cash") && item.value && !/^01[0125]\d{8}$/.test(item.value as string)) fail();
  }
}
