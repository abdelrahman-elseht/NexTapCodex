// Owns what "Add to contacts" saves on a customer's phone: which numbers, links and notes go in, and the vCard text
// (shell.js downloads it as it is). The owner's "Saved contact" screen reads the same list, so its preview is the truth.
// Which entries go in is decided by their `contact` switch (domain/profile-contacts.ts).
import type { BusinessProfileViewModel } from "../profile-view-model";
import { contactEntries, contactHref, hasContactList, kindName, localWhatsapp, type ContactEntry } from "../../domain/profile-contacts";
import { escapeVCard, foldVCard } from "../../domain/contact";
import { groupOpeningHours } from "./opening-hours-groups";
import { pageCopy } from "./site-copy";

export interface SavedContactLine { kind: ContactEntry["kind"]; value: string; label: string }

export interface SavedContact {
  name: string;
  phones: SavedContactLine[];
  emails: SavedContactLine[];
  links: SavedContactLine[];
  address: string;
  notes: string[];
}

const PHONE_KINDS: ReadonlySet<string> = new Set(["mobile", "landline", "sms", "whatsapp", "vodafone-cash", "orange-cash"]);
const digits = (value: string) => value.replace(/\D/g, "").replace(/^(?:20)?0?/, "");

export function savedContactOf(model: BusinessProfileViewModel): SavedContact {
  const language = model.language === "ar" ? "ar" : "en";
  const card: SavedContact = { name: model.businessName, phones: [], emails: [], links: [], address: model.location ?? "", notes: [] };
  const numbers = new Set<string>();
  const entries = contactEntries(model).filter((entry) => entry.contact && entry.value.trim());
  // Calls first: a WhatsApp on the same number is then not listed twice.
  for (const entry of [...entries].sort((a, b) => Number(a.kind === "whatsapp") - Number(b.kind === "whatsapp"))) {
    const own = entry.name?.trim() ?? "";
    const value = entry.kind === "whatsapp" ? localWhatsapp(entry.value) : entry.value.trim();
    if (PHONE_KINDS.has(entry.kind) && !/^https?:/i.test(value)) {
      const key = digits(value) || value;
      if (numbers.has(key)) continue;
      numbers.add(key);
      // A plain phone needs no label; the others are named so the customer can tell them apart.
      card.phones.push({ kind: entry.kind, value, label: own || (["mobile", "landline"].includes(entry.kind) ? "" : kindName(entry.kind, language)) });
    } else if (entry.kind === "email") {
      card.emails.push({ kind: entry.kind, value: value.replace(/^mailto:/i, ""), label: own });
    } else {
      const href = contactHref(entry);
      const label = own || kindName(entry.kind, language);
      if (/^https?:/i.test(href)) card.links.push({ kind: entry.kind, value: href, label });
      else card.notes.push(`${label}: ${value}`);
    }
  }

  const saved = model.savedContact;
  const copy = pageCopy(model);
  if (saved?.hours && model.openingHours.length) {
    const rows = groupOpeningHours(model.openingHours, language).map((row) => `${copy(row.day)}: ${row.hours}`);
    card.notes.push([copy("Opening hours"), ...rows].join("\n"));
  }
  if (saved?.description && model.about.body.trim()) card.notes.push(model.about.body.trim());
  if (saved?.note?.trim()) card.notes.push(saved.note.trim());
  return card;
}

/** Whether "Add to contacts" has anything to save: without it the page draws no band and no footer link. */
export function hasSomethingToSave(model: BusinessProfileViewModel): boolean {
  if (!hasContactList(model)) return Boolean(model.contact.vcard?.trim() || model.contact.phone.trim());
  const card = savedContactOf(model);
  return Boolean(card.phones.length || card.emails.length || card.links.length || card.notes.length);
}

/** The card as a .vcf file's text. */
export function vcardText(card: SavedContact): string {
  const name = escapeVCard(card.name);
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `FN:${name}`, `ORG:${name}`];
  let item = 0;
  const add = (property: string, value: string, label: string) => {
    if (!label) { lines.push(`${property}:${value}`); return; }
    item += 1;
    lines.push(`item${item}.${property}:${value}`, `item${item}.X-ABLabel:${escapeVCard(label)}`);
  };
  for (const phone of card.phones) add("TEL;TYPE=WORK", escapeVCard(phone.value), phone.label);
  for (const email of card.emails) add("EMAIL;TYPE=WORK", escapeVCard(email.value), email.label);
  for (const link of card.links) add("URL", link.value.replace(/[\r\n]/g, ""), link.label);
  if (card.address) lines.push(`ADR;TYPE=WORK:;;${escapeVCard(card.address)};;;;`);
  if (card.notes.length) lines.push(`NOTE:${escapeVCard(card.notes.join("\n\n"))}`);
  lines.push("END:VCARD");
  return lines.map(foldVCard).join("\r\n");
}
