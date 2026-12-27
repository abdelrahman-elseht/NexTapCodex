// Owns reading what an owner types or pastes into the add box: which kind of number or link it is, the value saved for it
// and the account name a social link carries. Also turns text typed under a picked icon into that kind's value, or the
// reason it cannot be one. Excludes the screens (add-box.tsx) and the save checks (domain/profile-contacts.ts).
import { plainDigits } from "@/apps/owner/number-text";
import { localWhatsapp, type ContactKind } from "@/workers/phase1-foundation/src/domain/profile-contacts";

export type Recognised = { kind: ContactKind; value: string; handle?: string | undefined };
export type Problem = "number" | "mobile" | "email" | "link";

const HOSTS: Array<[ContactKind, RegExp]> = [
  ["instagram", /^(?:instagram\.com|instagr\.am)$/], ["facebook", /^(?:facebook\.com|fb\.com|fb\.me|fb\.watch)$/],
  ["tiktok", /^(?:(?:vm\.)?tiktok\.com)$/], ["youtube", /^(?:youtube\.com|youtu\.be)$/], ["snapchat", /^snapchat\.com$/],
  ["x", /^(?:x\.com|twitter\.com)$/], ["linkedin", /^(?:[a-z]{2}\.)?linkedin\.com$/], ["threads", /^threads\.(?:net|com)$/],
  ["pinterest", /^(?:(?:[a-z]{2}\.)?pinterest\.[a-z.]+|pin\.it)$/], ["telegram", /^(?:t\.me|telegram\.me)$/],
  ["messenger", /^(?:m\.me|messenger\.com)$/], ["whatsapp", /^(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)$/],
  ["github", /^github\.com$/], ["behance", /^behance\.net$/], ["dribbble", /^dribbble\.com$/],
  ["location", /^(?:maps\.app\.goo\.gl|maps\.google\.[a-z.]+|maps\.apple\.com)$/], ["paypal", /^(?:paypal\.me|paypal\.com)$/],
  ["instapay", /^(?:ipn\.eg|instapay\.eg)$/],
];

/** Where an account name alone leads, for the icons that take one. */
const PROFILE: Partial<Record<ContactKind, string>> = {
  instagram: "https://instagram.com/", facebook: "https://facebook.com/", tiktok: "https://tiktok.com/@", youtube: "https://youtube.com/@",
  snapchat: "https://snapchat.com/add/", x: "https://x.com/", linkedin: "https://linkedin.com/in/", threads: "https://threads.net/@",
  pinterest: "https://pinterest.com/", telegram: "https://t.me/", messenger: "https://m.me/", github: "https://github.com/",
  behance: "https://behance.net/", dribbble: "https://dribbble.com/", paypal: "https://paypal.me/",
};
const HANDLE_KINDS: ReadonlySet<ContactKind> = new Set(["instagram", "tiktok", "x", "threads", "snapchat", "telegram"]);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/;
const PHONEISH = /^\+?[\d\s().-]+$/;
const DOMAINISH = /^(?:https?:\/\/)?(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#]\S*)?$/iu;

/** A typed number as it is kept: Egypt's +20 or 0020 becomes 0, spaces and dashes go. "" when it is not a number. */
export function phoneDigits(text: string): string {
  const plain = plainDigits(text).trim();
  if (!PHONEISH.test(plain)) return "";
  const bare = plain.replace(/[\s().-]/g, "").replace(/^(?:\+|00)20(?=\d)/, "0").replace(/^00/, "+").replace(/^0{2,}/, "0");
  // 3 digits covers a short hotline; 15 is the longest number there is. No country code starts with 0, and all zeros is no number.
  return /^(?:\+[1-9]\d{2,14}|\d{3,15})$/.test(bare) && !/^0+$/.test(bare) ? bare : "";
}

/** Digits typed as a number that are only zeros, which phoneDigits takes as no number at all. */
export function isAllZeros(text: string): boolean {
  const plain = plainDigits(text).trim();
  return PHONEISH.test(plain) && /^0+$/.test(plain.replace(/\D/g, ""));
}

export const isEgyptMobile = (digits: string): boolean => /^01[0125]\d{8}$/.test(digits);

function webAddress(text: string): URL | null {
  const trimmed = text.trim();
  if (!DOMAINISH.test(trimmed)) return null;
  try { return new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`); } catch { return null; }
}

const bareHost = (url: URL) => url.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, "");

/** The account name in a social link, such as "@northside"; none for a post or a numbered page. */
function handleOf(kind: ContactKind, url: URL): string | undefined {
  if (!PROFILE[kind] || kind === "paypal") return undefined;
  const parts = url.pathname.split("/").filter(Boolean);
  const name = (parts[0] === "in" || parts[0] === "add" || parts[0] === "company" ? parts[1] : parts[0])?.replace(/^@/, "");
  if (!name || /^(?:p|reels?|pages|groups|watch|channel|profile\.php|share|explore|c)$/i.test(name) || name.length > 40) return undefined;
  return HANDLE_KINDS.has(kind) ? `@${name}` : name;
}

function linkKindOf(url: URL): ContactKind {
  const host = bareHost(url);
  if (/^google\.[a-z.]+$|(?:^|\.)goo\.gl$|^g\.page$|^search\.google\.com$/.test(host)) {
    if (host === "g.page" || /writereview|\/review\b/i.test(url.pathname)) return "google-reviews";
    if (host === "maps.app.goo.gl" || url.pathname.startsWith("/maps")) return "location";
  }
  const known = HOSTS.find(([, pattern]) => pattern.test(host));
  if (known) return known[0];
  return url.pathname.length > 1 || url.search ? "link" : "website";
}

function fromAddress(kind: ContactKind, url: URL): Recognised {
  if (kind === "whatsapp") return { kind, value: localWhatsapp(url.href) };
  const handle = handleOf(kind, url);
  return { kind, value: url.href, ...(handle ? { handle } : {}) };
}

/** What the text looks like on its own, or null while it is not yet one thing. */
export function recognise(input: string): Recognised | null {
  const text = plainDigits(input).trim();
  if (!text) return null;
  const digits = phoneDigits(text);
  if (digits) {
    if (digits.length < 3) return null;
    if (isEgyptMobile(digits)) return { kind: "mobile", value: digits };
    // Egypt's landlines, hotlines and short numbers; anything else with a country code is taken as a mobile.
    if (/^0[2-9]\d{7,8}$/.test(digits) || /^1\d{2,5}$/.test(digits)) return { kind: "landline", value: digits };
    if (digits.startsWith("+") && digits.length >= 9) return { kind: "mobile", value: digits };
    return null;
  }
  if (/@instapay$/i.test(text)) return { kind: "instapay", value: text };
  if (EMAIL.test(text)) return { kind: "email", value: text };
  if (/^mailto:/i.test(text)) return EMAIL.test(text.slice(7)) ? { kind: "email", value: text.slice(7) } : null;
  if (/^@[A-Za-z0-9._]{2,30}$/.test(text)) return { kind: "instagram", value: `${PROFILE.instagram}${text.slice(1)}`, handle: text };
  const url = webAddress(text);
  return url ? fromAddress(linkKindOf(url), url) : null;
}

const NUMBER_KINDS: ReadonlySet<ContactKind> = new Set(["mobile", "landline", "whatsapp", "sms", "vodafone-cash", "orange-cash"]);
export const isNumberKind = (kind: ContactKind): boolean => NUMBER_KINDS.has(kind);

/** The text typed under a picked icon (or in an entry's box), as that kind keeps it. */
export function valueFor(kind: ContactKind, input: string): Recognised | { problem: Problem } {
  const text = plainDigits(input).trim();
  const digits = phoneDigits(text);
  if (kind === "vodafone-cash" || kind === "orange-cash") return isEgyptMobile(digits) ? { kind, value: digits } : { problem: "mobile" };
  if (isNumberKind(kind)) {
    if (digits) return { kind, value: digits };
    const url = kind === "whatsapp" ? webAddress(text) : null;
    return url && bareHost(url).endsWith("whatsapp.com") || url && bareHost(url) === "wa.me" ? fromAddress(kind, url!) : { problem: "number" };
  }
  if (kind === "email") {
    const address = text.replace(/^mailto:/i, "");
    return EMAIL.test(address) ? { kind, value: address } : { problem: "email" };
  }
  if (kind === "bank") return text ? { kind, value: text } : { problem: "number" };
  if (kind === "instapay" && (digits || /@instapay$/i.test(text))) return { kind, value: digits || text };
  if (kind === "telegram" && digits) return { kind, value: `https://t.me/+${digits.replace(/^0(?=1)/, "20").replace(/^\+/, "")}` };
  const url = webAddress(text);
  if (url) return fromAddress(kind, url);
  const name = text.replace(/^@/, "");
  const base = PROFILE[kind];
  if (base && /^[A-Za-z0-9._-]{2,60}$/.test(name)) return fromAddress(kind, new URL(`${base}${name}`));
  return { problem: "link" };
}
