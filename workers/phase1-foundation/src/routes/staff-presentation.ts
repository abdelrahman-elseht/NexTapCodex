// Owns staff palette CRUD and page presentation mutations.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { requireCapability } from "../security/identity";
import { archiveProfilePalette, cloneProfilePalette, createProfilePalette, listProfilePalettes, updateProfilePalette } from "../domain/palettes";
import { assignPageBusinessTypePreset, listBusinessTypePresets } from "../domain/profile-presentation";
import { setQuickActionsPerRow } from "../domain/drafts";
import { updateSection } from "../domain/drafts";
import { validateOrderCharges, type OrderCharges } from "../domain/order-charges";
import { isQuickActionsPerRow, type QuickActionsPerRow } from "../domain/profile-quick-actions";
import { input, identifier, revision, scope } from "./owner";

type App = { Bindings: Env; Variables: AppVariables };
const business = "/admin/businesses/:businessId";
const page = business + "/pages/:pageId";
const router = new Hono<App>();

router.get("/admin/profile-palettes", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  return context.json({ palettes: await listProfilePalettes(context.env.DB) });
});

// The palettes are shared by every business, so only an administrator changes them (an editor may work on some businesses only).
router.post("/admin/profile-palettes", async (context) => {
  const denied = requireCapability(context, "palettes:manage");
  if (denied) return denied;
  const body = await input(context, z.object({ nameEn: z.string().trim().min(1).max(100), nameAr: z.string().trim().min(1).max(100),
    primaryColor: z.string(), secondaryColor: z.string() }).strict());
  return context.json(await createProfilePalette(context.env.DB, { ...body, actorId: context.get("actor").subject }), 201);
});

router.post("/admin/profile-palettes/:paletteId/clone", async (context) => {
  const denied = requireCapability(context, "palettes:manage");
  if (denied) return denied;
  const body = await input(context, z.object({ nameEn: z.string().trim().min(1).max(100), nameAr: z.string().trim().min(1).max(100) }).strict());
  return context.json(await cloneProfilePalette(context.env.DB, { ...body, sourceId: context.req.param("paletteId") ?? "",
    actorId: context.get("actor").subject }), 201);
});

router.put("/admin/profile-palettes/:paletteId", async (context) => {
  const denied = requireCapability(context, "palettes:manage");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, nameEn: z.string().trim().min(1).max(100),
    nameAr: z.string().trim().min(1).max(100), primaryColor: z.string(), secondaryColor: z.string() }).strict());
  return context.json(await updateProfilePalette(context.env.DB, { ...body, id: context.req.param("paletteId") ?? "",
    actorId: context.get("actor").subject }));
});

router.post("/admin/profile-palettes/:paletteId/archive", async (context) => {
  const denied = requireCapability(context, "palettes:manage");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision }).strict());
  return context.json(await archiveProfilePalette(context.env.DB, { ...body, id: context.req.param("paletteId") ?? "",
    actorId: context.get("actor").subject }));
});

router.get("/admin/business-type-presets", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  return context.json({ presets: listBusinessTypePresets() });
});

router.put(page + "/business-type-preset", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, presetId: identifier }).strict());
  return context.json(await assignPageBusinessTypePreset(context.env.DB, { ...scope(context), presetId: body.presetId,
    expectedRevision: body.expectedRevision, actorId: context.get("actor").subject }));
});

router.put(page + "/quick-actions", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, quickActionsPerRow: z.custom<QuickActionsPerRow>(isQuickActionsPerRow) }).strict());
  const draftRevision = await setQuickActionsPerRow(context.env.DB, { ...scope(context), ...body });
  return context.json({ draftRevision, quickActionsPerRow: body.quickActionsPerRow });
});

router.get(page + "/order-charges", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const row = await context.env.DB.prepare(`SELECT p.draft_revision AS draftRevision,s.content_json AS content
    FROM business_pages p JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(context.req.param("pageId"), context.req.param("businessId"))
    .first<{ draftRevision: number; content: string }>();
  if (!row) return context.json({ error: "page_not_found" }, 404);
  const profile = JSON.parse(row.content) as { orderCharges?: OrderCharges };
  return context.json({ draftRevision: row.draftRevision, orderCharges: profile.orderCharges ?? {} });
});

router.put(page + "/order-charges", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, orderCharges: z.unknown() }).strict());
  validateOrderCharges(body.orderCharges);
  const row = await context.env.DB.prepare(`SELECT content_json AS content FROM page_sections
    WHERE page_id=? AND section_kind='profile-view' AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND deleted_at IS NULL)`)
    .bind(context.req.param("pageId"), context.req.param("pageId"), context.req.param("businessId"))
    .first<{ content: string }>();
  if (!row) return context.json({ error: "page_not_found" }, 404);
  const profile = JSON.parse(row.content) as Record<string, unknown>;
  const draftRevision = await updateSection(context.env.DB, { ...scope(context), sectionKind: "profile-view",
    content: { ...profile, orderCharges: body.orderCharges }, expectedRevision: body.expectedRevision, actorId: context.get("actor").subject });
  return context.json({ draftRevision, orderCharges: body.orderCharges });
});

router.get(page + "/vodafone-cash", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const row = await context.env.DB.prepare(`SELECT p.draft_revision AS draftRevision,s.content_json AS content
    FROM business_pages p JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(context.req.param("pageId"), context.req.param("businessId"))
    .first<{ draftRevision: number; content: string }>();
  if (!row) return context.json({ error: "page_not_found" }, 404);
  const profile = JSON.parse(row.content) as { payments?: Array<{ alt?: string }>; vodafoneCash?: { number?: string } };
  return context.json({ draftRevision: row.draftRevision, enabled: profile.payments?.some((payment) => payment.alt?.toLowerCase() === "vodafone cash") ?? false,
    number: profile.vodafoneCash?.number ?? "" });
});

router.put(page + "/vodafone-cash", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, number: z.string().regex(/^01[0125][0-9]{8}$/) }).strict());
  const row = await context.env.DB.prepare(`SELECT content_json AS content FROM page_sections
    WHERE page_id=? AND section_kind='profile-view' AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND deleted_at IS NULL)`)
    .bind(context.req.param("pageId"), context.req.param("pageId"), context.req.param("businessId"))
    .first<{ content: string }>();
  if (!row) return context.json({ error: "page_not_found" }, 404);
  const profile = JSON.parse(row.content) as { payments?: Array<{ alt?: string }>; [key: string]: unknown };
  if (!profile.payments?.some((payment) => payment.alt?.toLowerCase() === "vodafone cash")) return context.json({ error: "vodafone_cash_option_missing" }, 409);
  const draftRevision = await updateSection(context.env.DB, { ...scope(context), sectionKind: "profile-view",
    content: { ...profile, vodafoneCash: { number: body.number } }, expectedRevision: body.expectedRevision, actorId: context.get("actor").subject });
  return context.json({ draftRevision, number: body.number });
});

export default router;
