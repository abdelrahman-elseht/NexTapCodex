// Owns the mobile wallet windows (Vodafone Cash, Orange Cash): which wallets a page pays to, their dial codes, and one
// window per wallet, copied from the static window in site-body-overlays.ts. The payment tiles (site-profile-bands.ts)
// open them by id; windows.js fills each code from the amount. Excludes the other payment methods.
import { escapeHtml } from "../profile-view-model";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { contactEntries, hasContactList, kindName, type ContactEntry } from "../../domain/profile-contacts";
import { contactIconSvg } from "../../domain/profile-contact-icons";
import { pageCopy } from "./site-copy";

export interface Wallet {
  /** The dial code up to the amount: windows.js adds the amount and "#". */
  code: string;
  /** The window's title: the method, and the owner's name for this number. */
  name: string;
  /** What the tile reads. */
  label: string;
  icon: string;
  /** The tap counter's method name (domain/profile-tracking.ts paymentMethod). */
  method: string;
  /** The entry, when the owner keeps a list. */
  entryId?: string;
}

const CODES: Partial<Record<ContactEntry["kind"], (number: string) => string>> = {
  "vodafone-cash": (number) => `*9*7*${number}*`,
  "orange-cash": (number) => `*7115*7*${number}*`,
};

export const isWalletKind = (kind: ContactEntry["kind"]): boolean => kind in CODES;

const vodafoneIcon = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><use href="#site-icon-vodafone"/></svg>';

/** Every wallet of the page, in the order of its tiles. A page with no list has at most the one Vodafone Cash number. */
export function wallets(model: BusinessProfileViewModel): Wallet[] {
  const language = model.language === "ar" ? "ar" : "en";
  if (!hasContactList(model)) {
    const listed = model.payments.some((image) => ["vodafone cash", "فودافون كاش"].includes(image.alt.trim().toLowerCase()));
    if (!listed || !model.vodafoneCash) return [];
    const name = pageCopy(model)("Vodafone Cash");
    return [{ code: CODES["vodafone-cash"]!(model.vodafoneCash.number), name, label: name, icon: vodafoneIcon, method: "vodafone_cash" }];
  }
  return contactEntries(model).flatMap((entry) => {
    const code = CODES[entry.kind];
    const value = entry.value.trim();
    if (!code || !value) return [];
    const method = kindName(entry.kind, language);
    const own = entry.name?.trim() ?? "";
    return [{ code: code(value), name: own ? `${method} · ${own}` : method, label: own || method,
      icon: entry.kind === "vodafone-cash" ? vodafoneIcon : contactIconSvg(entry.kind),
      method: entry.kind === "vodafone-cash" ? "vodafone_cash" : "orange_cash", entryId: entry.id }];
  });
}

export const walletWindowId = (index: number): string => (index ? `vf-sheet-${index + 1}` : "vf-sheet");

const WINDOW = /<dialog class="md-dialog is-center" id="vf-sheet"[\s\S]*?<\/dialog>/;

/** The page's overlays with one wallet window per wallet; with none, the window is left out. */
export function walletWindows(overlays: string, list: Wallet[]): string {
  return overlays.replace(WINDOW, (window) => list.map((wallet, index) => {
    const own = index ? window.replace(/(id|aria-labelledby)="(vf-[a-z]+)"/g, `$1="$2-${index + 1}"`) : window;
    return own
      .replace(/id="vf-sheet(?:-\d+)?"/, () => `id="${walletWindowId(index)}" data-ussd="${escapeHtml(wallet.code)}"`)
      .replace(/(<div class="pay-head"[^>]*>)[\s\S]*?(<\/div>)/, (_, open: string, close: string) => `${open}${wallet.icon}<span dir="auto">${escapeHtml(wallet.name)}</span>${close}`);
  }).join("\n"));
}
