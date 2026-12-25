// Owns Wi-Fi credentials and the owner-rendered QR image in the profile-view draft. Excludes lead forms and QR drawing (the owner browser renders the image).
// Never log Wi-Fi credentials or echo them in errors.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { wifiNetworkPart } from "./content-print";
import { updateSection } from "./drafts";

export interface WifiNetwork {
  ssid: string;
  /** Null means an open network. */
  password: string | null;
  /** SVG of the QR code the owner browser drew for this network; null or omitted clears the stored code. Published as its own file. */
  qrSvg?: string | null | undefined;
}

/** The stored code is about 7 KB for a typical network and about 15 KB for a long Arabic one; the cap bounds the draft row. */
const MAX_QR_SVG_CHARS = 32_000;
const SVG_OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ';
/** Only the elements the owner generator writes; the file is served as an image, never as a page. */
const SVG_TAGS = new Set(["svg", "defs", "linearGradient", "stop", "rect", "g", "path"]);

/** True for the generator's SVG: shapes and gradients only, no scripts, links or event handlers. */
export function isWifiQrSvg(value: string): boolean {
  if (value.length > MAX_QR_SVG_CHARS || !value.startsWith(SVG_OPEN) || !value.endsWith("</svg>")) return false;
  const tags = value.match(/<\/?[A-Za-z]+/g) ?? [];
  if (!tags.every((tag) => SVG_TAGS.has(tag.replace(/^<\/?/, "")))) return false;
  return !/\son[a-z]+\s*=|href|xlink|script|<!/i.test(value);
}

interface StoredWifi extends Record<string, unknown> {
  slug?: unknown; skipEnabled?: unknown; fields?: unknown;
  ssid?: unknown; password?: unknown; qrSvg?: unknown;
}

export function validateWifiNetwork(input: WifiNetwork): WifiNetwork {
  const ssid = input.ssid.trim();
  if (ssid.length < 1 || ssid.length > 32) throw new DomainError("invalid_wifi_network", 422);
  const password = input.password === "" ? null : input.password;
  // WPA2/WPA3 passphrases are 8 to 63 characters; an empty password means an open network.
  if (password !== null && (password.length < 8 || password.length > 63)) throw new DomainError("invalid_wifi_password", 422);
  const qrSvg = input.qrSvg ?? null;
  if (qrSvg !== null && !isWifiQrSvg(qrSvg)) throw new DomainError("invalid_wifi_qr", 422);
  return { ssid, password, qrSvg };
}

export async function getOwnerWifiNetwork(db: D1Database, input: { businessId: string; pageId: string }):
  Promise<WifiNetwork & { draftRevision: number; entitled: boolean }> {
  const row = await db.prepare(`SELECT p.draft_revision AS draftRevision, s.content_json AS content
    FROM business_pages p JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(input.pageId, input.businessId)
    .first<{ draftRevision: number; content: string }>();
  if (!row) throw new DomainError("page_not_found", 404);
  const profile = JSON.parse(row.content) as { wifi?: StoredWifi };
  const wifi = profile.wifi ?? {};
  return {
    draftRevision: row.draftRevision, entitled: await isWifiEntitled(db, input.businessId),
    ssid: typeof wifi.ssid === "string" ? wifi.ssid : "",
    password: typeof wifi.password === "string" ? wifi.password : null,
  };
}

export async function saveOwnerWifiNetwork(db: D1Database, input: {
  businessId: string; pageId: string; actorId: string; expectedRevision: number; network: WifiNetwork; after?: string[] | undefined;
}): Promise<{ draftRevision: number }> {
  if (!(await isWifiEntitled(db, input.businessId))) throw new DomainError("wifi_leads_not_entitled", 403);
  const row = await db.prepare(`SELECT s.content_json AS content FROM page_sections s
    JOIN business_pages p ON p.id=s.page_id AND p.business_id=? AND p.deleted_at IS NULL
    WHERE s.page_id=? AND s.section_kind='profile-view'`).bind(input.businessId, input.pageId).first<{ content: string }>();
  if (!row) throw new DomainError("page_not_found", 404);
  const profile = JSON.parse(row.content) as { wifi?: StoredWifi } & Record<string, unknown>;
  const existing: StoredWifi = profile.wifi ?? {};
  // Keep the access-window settings the owner set through the Wi-Fi form; the slug also marks the Wi-Fi quick action as present.
  const wifi: StoredWifi = {
    ...existing,
    slug: typeof existing.slug === "string" && existing.slug ? existing.slug : "wifi",
    skipEnabled: typeof existing.skipEnabled === "boolean" ? existing.skipEnabled : false,
    ssid: input.network.ssid,
  };
  if (input.network.password === null) delete wifi.password; else wifi.password = input.network.password;
  // The code always matches the saved network: a save without one removes the old code, and the page draws the QR instead.
  if (input.network.qrSvg) wifi.qrSvg = input.network.qrSvg; else delete wifi.qrSvg;
  const draftRevision = await updateSection(db, { businessId: input.businessId, pageId: input.pageId, sectionKind: "profile-view",
    content: { ...profile, wifi }, expectedRevision: input.expectedRevision, actorId: input.actorId,
    after: input.after, printed: (stored) => wifiNetworkPart((stored.wifi ?? {}) as StoredWifi) });
  return { draftRevision };
}

async function isWifiEntitled(db: D1Database, businessId: string): Promise<boolean> {
  const row = await db.prepare("SELECT enabled FROM business_feature_entitlements WHERE business_id=? AND feature_id='wifi_leads'")
    .bind(businessId).first<{ enabled: number }>();
  return row?.enabled === 1;
}
