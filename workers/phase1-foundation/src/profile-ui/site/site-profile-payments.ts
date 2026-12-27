// The tiles of the Payment options band (site-profile-bands.ts): a wallet opens its window (site-wallet-window.ts), a link
// opens, other text is copied by a tap. Excludes the band around them and the windows themselves.
import { escapeHtml, safeHref } from "../profile-view-model";
import type { BusinessProfileViewModel, ProfileImage } from "../profile-view-model";
import { paymentMethod } from "../../domain/profile-tracking";
import { contactEntries, hasContactList, isPaymentKind, kindName, type ContactEntry } from "../../domain/profile-contacts";
import { contactIconSvg } from "../../domain/profile-contact-icons";
import { analyticsAttr } from "./site-profile-helpers";
import { isWalletKind, walletWindowId, wallets, type Wallet } from "./site-wallet-window";

type Model = BusinessProfileViewModel;

const payIcon = (body: string) => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const spriteIcon = (name: "vodafone" | "instapay") => payIcon(`<use href="#site-icon-${name}"/>`);

/** A tile that opens its wallet's window (site-wallet-window.ts). */
function walletTile(wallet: Wallet, index: number, model: Model): string {
  const tracking = analyticsAttr(model.analyticsActions, `pay:${wallet.method}`);
  return `<button class="pay" type="button" data-md-trigger aria-controls="${walletWindowId(index)}" aria-haspopup="dialog" aria-label="${escapeHtml(wallet.name)}"${tracking}>${wallet.icon}<span dir="auto">${escapeHtml(wallet.label)}</span></button>`;
}

/** One way to pay from the owner's list that is not a wallet: a link opens; other text is copied by a tap. */
function paymentTile(entry: ContactEntry, model: Model): string {
  const language = model.language === "ar" ? "ar" : "en";
  const method = kindName(entry.kind, language);
  const own = entry.name?.trim() ?? "";
  const name = own ? `${method} · ${own}` : method;
  const tracking = analyticsAttr(model.analyticsActions, `pay:${paymentMethod(kindName(entry.kind, "en"))}`);
  const icon = entry.kind === "vodafone-cash" ? spriteIcon("vodafone") : entry.kind === "instapay" ? spriteIcon("instapay") : contactIconSvg(entry.kind);
  const value = entry.value.trim();
  const inner = `${icon}<span dir="auto">${escapeHtml(own || method)}</span>`;
  if (!isWalletKind(entry.kind) && /^https:\/\//i.test(value)) return `<a class="pay" href="${safeHref(value)}" target="_blank" rel="noopener" aria-label="${escapeHtml(name)}"${tracking}>${inner}</a>`;
  if (!isWalletKind(entry.kind) && value) return `<button class="pay" type="button" data-copy="${escapeHtml(value)}" aria-label="${escapeHtml(`${name}: ${value}`)}"${tracking}>${inner}</button>`;
  return `<div class="pay"${tracking}>${inner}</div>`;
}

// A method from the older `payments` field.
function fieldPaymentTile(image: ProfileImage, model: Model): string {
  const method = paymentMethod(image.alt);
  // The method is read from the name, which may be Arabic (paymentMethod keeps Latin letters only): both spellings get the icon.
  const icon = method === "instapay" || /إنستاباي/.test(image.alt) ? "instapay" : method === "vodafone_cash" || /فودافون/.test(image.alt) ? "vodafone" : undefined;
  return `<div class="pay"${analyticsAttr(model.analyticsActions, `pay:${method}`)}>${icon ? spriteIcon(icon) : ""}<span dir="auto">${escapeHtml(image.alt)}</span></div>`;
}

/** The tiles in order: the owner's list, or the older field, where "Vodafone Cash" opens the window once a number is set. */
export function paymentTiles(model: Model): string[] {
  const open = wallets(model);
  if (!hasContactList(model)) {
    return model.payments.map((image) => (open.length && ["vodafone cash", "فودافون كاش"].includes(image.alt.trim().toLowerCase())
      ? walletTile(open[0]!, 0, model) : fieldPaymentTile(image, model)));
  }
  // Methods the list does not know stay as they were written.
  const known = /^\s*(instapay|إنستاباي|vodafone cash|فودافون كاش)\s*$/i;
  return [
    // a way to pay with nothing to pay to is left off
    ...contactEntries(model).filter((entry) => isPaymentKind(entry.kind) && entry.value.trim()).map((entry) => {
      const index = open.findIndex((wallet) => wallet.entryId === entry.id);
      return index < 0 ? paymentTile(entry, model) : walletTile(open[index]!, index, model);
    }),
    ...model.payments.filter((image) => !known.test(image.alt)).map((image) => fieldPaymentTile(image, model)),
  ];
}
