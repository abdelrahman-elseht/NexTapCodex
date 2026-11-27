import { dialablePhone, vcardPhoneType } from "../../../../../src/lib/business/phone";
import type { ContactProjectionV1 } from "../../publication-snapshot";

const CONTACT_FIELD_KINDS = new Set(["phone", "email", "website", "address", "whatsapp", "social", "hours", "notes", "custom"]);
const PHONE_TYPES = new Set(["mobile", "landline", "work", "other"]);
const MAX_NOTE_BYTES = 32 * 1024;
const MAX_VCARD_BYTES = 300 * 1024;
const encoder = new TextEncoder();

type ContactField = { kind: string; label: string; value: string; phoneType?: string };
type PublishedContact = ContactProjectionV1 & { fields: readonly ContactField[] };

/** Serializes only an enabled v1 published contact projection. */
export function serializeContactVCard(value: unknown): string | null {
  if (!isRecord(value) || value.version !== 1 || value.enabled !== true) return null;
  const contact = validateContact(value);
  const primaryPhone = dialablePhone(contact.primaryPhone);
  const phones = new Set([primaryPhone]);
  const urls = new Set<string>();
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${escapeText(contact.displayName)}`,
    "N:;;;;",
    `ORG:${escapeText(contact.organization || contact.displayName)}`,
    `TEL;TYPE=${vcardPhoneType(phoneType(contact.primaryPhoneType))}:${primaryPhone}`,
  ];
  const notes: string[] = [];

  for (const field of contact.fields) {
    appendField(field, lines, notes, phones, urls);
  }

  const note = notes.join("\n");
  if (byteLength(note) > MAX_NOTE_BYTES) throw new TypeError("Published contact notes exceed the vCard limit.");
  if (note) lines.push(`NOTE:${escapeText(note)}`);
  lines.push("END:VCARD");

  const card = `${lines.map(foldLine).join("\r\n")}\r\n`;
  if (byteLength(card) > MAX_VCARD_BYTES) throw new TypeError("Published contact exceeds the vCard limit.");
  return card;
}

function validateContact(value: Record<string, unknown>): PublishedContact {
  if (typeof value.displayName !== "string" || !value.displayName.trim()) throw new TypeError("Published contact display name is required.");
  if (typeof value.organization !== "string" || typeof value.primaryPhone !== "string" || !Array.isArray(value.fields)) {
    throw new TypeError("Published contact projection is malformed.");
  }
  if (value.fields.length > 30) throw new TypeError("Published contact has too many fields.");
  validateText(value.displayName, 2000);
  validateText(value.organization, 2000);
  const primaryPhone = dialablePhone(value.primaryPhone);
  if (!primaryPhone) throw new TypeError("Published contact primary phone is invalid.");
  if (value.primaryPhoneType !== undefined) phoneType(value.primaryPhoneType);
  const fields = value.fields.map(validateField);
  return { ...value, version: 1, enabled: true, displayName: value.displayName, organization: value.organization, primaryPhone: value.primaryPhone, fields } as PublishedContact;
}

function validateField(value: unknown): ContactField {
  if (!isRecord(value) || typeof value.kind !== "string" || !CONTACT_FIELD_KINDS.has(value.kind)
      || typeof value.label !== "string" || typeof value.value !== "string") {
    throw new TypeError("Published contact field is malformed.");
  }
  validateText(value.label, 100);
  validateText(value.value, 2000);
  const fieldPhoneType = phoneType(value.phoneType);
  return { kind: value.kind, label: value.label, value: value.value, ...(fieldPhoneType ? { phoneType: fieldPhoneType } : {}) };
}

function appendField(field: ContactField, lines: string[], notes: string[], phones: Set<string>, urls: Set<string>): void {
  if (field.kind === "phone") {
    const phone = dialablePhone(field.value);
    if (!phone) throw new TypeError("Published contact phone is invalid.");
    if (!phones.has(phone)) {
      phones.add(phone);
      lines.push(`TEL;TYPE=${vcardPhoneType(phoneType(field.phoneType))}:${phone}`);
    }
    return;
  }
  if (field.kind === "email") {
    if (field.value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field.value)) throw new TypeError("Published contact email is invalid.");
    lines.push(`EMAIL;TYPE=INTERNET:${escapeText(field.value)}`);
    return;
  }
  if (["website", "social", "whatsapp"].includes(field.kind)) {
    appendUrl(field.label, field.value, lines, urls);
    return;
  }
  if (field.kind === "address") {
    lines.push(`ADR;TYPE=WORK:;;${escapeText(field.value)};;;;`);
    return;
  }
  if (["hours", "notes", "custom"].includes(field.kind)) {
    const parsed = extractUrls(field.value);
    for (const url of parsed.urls) appendUrl(field.label, url, lines, urls);
    if (parsed.text) notes.push(`${field.label || field.kind}: ${parsed.text}`);
    return;
  }
  throw new TypeError("Unsupported published contact field.");
}

function appendUrl(label: string, value: string, lines: string[], urls: Set<string>): void {
  if (!isSafeWebUrl(value)) throw new TypeError("Published contact URL is invalid.");
  if (urls.has(value)) return;
  urls.add(value);
  const type = label.trim().replace(/[^A-Za-z0-9-]/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  lines.push(type ? `URL;TYPE=${type}:${escapeText(value)}` : `URL:${escapeText(value)}`);
}

function extractUrls(value: string): { urls: string[]; text: string } {
  const urls: string[] = [];
  const text = value.replace(/https?:\/\/[^\s<>\"]+/gi, (token) => {
    const url = token.replace(/[.,;!?)}\]]+$/, "");
    if (!isSafeWebUrl(url)) return token;
    urls.push(url);
    return token.slice(url.length);
  }).replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
  return { urls, text };
}

function isSafeWebUrl(value: string): boolean {
  if (!value || value.length > 2048 || /[\u0000-\u0020\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

function phoneType(value: unknown): "mobile" | "landline" | "work" | "other" | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !PHONE_TYPES.has(value)) throw new TypeError("Published contact phone type is invalid.");
  return value as "mobile" | "landline" | "work" | "other";
}

function validateText(value: string, maxCharacters: number): void {
  if (value.length > maxCharacters || byteLength(value) > 8192 || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(value)) {
    throw new TypeError("Published contact text is invalid.");
  }
}

function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
}

function foldLine(value: string): string {
  const folded: string[] = [];
  let line = "";
  let octets = 0;
  for (const character of value) {
    const size = byteLength(character);
    if (octets + size > 75) {
      folded.push(line);
      line = " ";
      octets = 1;
    }
    line += character;
    octets += size;
  }
  folded.push(line);
  return folded.join("\r\n");
}

function byteLength(value: string): number {
  return encoder.encode(value).byteLength;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
