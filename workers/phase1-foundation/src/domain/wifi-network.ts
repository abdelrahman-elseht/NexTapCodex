// Owns the owner's Wi-Fi network name, password, and QR image reference stored on the profile-view draft; excludes Wi-Fi lead forms, route auth, and public rendering.
// Passwords are stored and returned only to the owner route; never log or echo them in error details.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { updateSection } from "./drafts";

export interface WifiNetwork {
  ssid: string;
  /** Null means an open network. */
  password: string | null;
  /** Private raster media asset of this page, or null when no QR image is set. */
  qrMediaAssetId: string | null;
}

interface StoredWifi extends Record<string, unknown> {
  slug?: unknown; skipEnabled?: unknown; fields?: unknown;
  ssid?: unknown; password?: unknown; qrMediaAssetId?: unknown;
}

export function validateWifiNetwork(input: { ssid: string; password: string | null; qrMediaAssetId: string | null }): WifiNetwork {
  const ssid = input.ssid.trim();
  if (ssid.length < 1 || ssid.length > 32) throw new DomainError("invalid_wifi_network", 422);
  const password = input.password === "" ? null : input.password;
  // WPA2/WPA3 passphrases are 8 to 63 characters; an empty password means an open network.
  if (password !== null && (password.length < 8 || password.length > 63)) throw new DomainError("invalid_wifi_password", 422);
  const qrMediaAssetId = input.qrMediaAssetId?.trim() || null;
  return { ssid, password, qrMediaAssetId };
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
    qrMediaAssetId: typeof wifi.qrMediaAssetId === "string" ? wifi.qrMediaAssetId : null,
  };
}

export async function saveOwnerWifiNetwork(db: D1Database, input: {
  businessId: string; pageId: string; actorId: string; expectedRevision: number; network: WifiNetwork;
}): Promise<{ draftRevision: number }> {
  if (!(await isWifiEntitled(db, input.businessId))) throw new DomainError("wifi_leads_not_entitled", 403);
  if (input.network.qrMediaAssetId) {
    const media = await db.prepare(`SELECT 1 AS found FROM media_assets
      WHERE id=? AND business_id=? AND page_id=? AND privacy='private' AND media_role IN ('original','draft') AND deleted_at IS NULL`)
      .bind(input.network.qrMediaAssetId, input.businessId, input.pageId).first<{ found: number }>();
    if (!media) throw new DomainError("wifi_qr_media_invalid", 422);
  }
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
    qrMediaAssetId: input.network.qrMediaAssetId,
  };
  if (input.network.password === null) delete wifi.password; else wifi.password = input.network.password;
  const draftRevision = await updateSection(db, { businessId: input.businessId, pageId: input.pageId, sectionKind: "profile-view",
    content: { ...profile, wifi }, expectedRevision: input.expectedRevision, actorId: input.actorId });
  return { draftRevision };
}

async function isWifiEntitled(db: D1Database, businessId: string): Promise<boolean> {
  const row = await db.prepare("SELECT enabled FROM business_feature_entitlements WHERE business_id=? AND feature_id='wifi_leads'")
    .bind(businessId).first<{ enabled: number }>();
  return row?.enabled === 1;
}
