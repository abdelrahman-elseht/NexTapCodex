// Owns staff profile-QR routes: read and save a business's QR look (gradient, centre logo, size, shape), the QR details of
// every page for downloads, and the private brand logo the QR can show. Mounted in routes/staff-admin.ts, behind the staff
// sign-in and business grant checks in routes/domain.ts. Rules live in domain/qr-style.ts, domain/qr-share.ts and
// domain/staff-brand.ts.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { requireCapability } from "../security/identity";
import { getBusinessQrShare } from "../domain/qr-share";
import { readQrStyle } from "../domain/qr-style";
import { updateBusinessQrStyle } from "../domain/staff-brand";

type App = { Bindings: Env; Variables: AppVariables };
const business = "/admin/businesses/:businessId";
const router = new Hono<App>();
const styleInput = z.object({ expectedRevision: z.number().int().positive(), qrStyle: z.unknown() }).strict();

router.get(business + "/qr", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  context.header("cache-control", "private, no-store");
  return context.json(await getBusinessQrShare(context.env, context.req.param("businessId") ?? ""));
});

router.put(business + "/qr-style", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = styleInput.parse(await context.req.json());
  const qrStyle = body.qrStyle === null ? null : readQrStyle(body.qrStyle);
  if (body.qrStyle !== null && !qrStyle) return context.json({ error: "invalid_qr_style" }, 400);
  const businessId = context.req.param("businessId") ?? "";
  await updateBusinessQrStyle(context.env.DB, { businessId, expectedRevision: body.expectedRevision, qrStyle,
    actorId: context.get("actor").subject });
  const share = await getBusinessQrShare(context.env, businessId);
  return context.json({ style: share.style, revision: share.revision });
});

// The business's brand logo bytes, so the staff QR preview and downloads can place it. Private, never cached.
router.get(business + "/brand/logo", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const asset = await context.env.DB.prepare(`SELECT m.object_key,m.content_type,m.byte_length,m.sha256 FROM business_brand_settings s
    JOIN media_assets m ON m.id=s.logo_media_asset_id AND m.business_id=s.business_id
    WHERE s.business_id=? AND m.privacy='private' AND m.media_role IN ('original','draft') AND m.deleted_at IS NULL`)
    .bind(businessId).first<{ object_key: string; content_type: string; byte_length: number; sha256: string }>();
  if (!asset || !["image/webp", "image/avif"].includes(asset.content_type) || !/^[a-f0-9]{64}$/.test(asset.sha256) ||
    !Number.isSafeInteger(asset.byte_length) || !asset.object_key.startsWith(`private/${businessId}/`)) return context.json({ error: "not_found" }, 404);
  const object = await context.env.PRIVATE_MEDIA.get(asset.object_key);
  if (!object) return context.json({ error: "not_found" }, 404);
  const bytes = await object.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (digest !== asset.sha256 || bytes.byteLength !== asset.byte_length) return context.json({ error: "not_found" }, 404);
  return new Response(bytes, { headers: { "content-type": asset.content_type, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
});

export default router;
