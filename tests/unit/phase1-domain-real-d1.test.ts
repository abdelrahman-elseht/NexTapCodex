import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { PlatformProxy } from "wrangler";
import type { D1Database } from "@cloudflare/workers-types";
import { getCatalog, getPublishedCatalog, publishCatalog, saveCatalog, saveCatalogCustomField, saveCatalogOptionGroup, type CatalogProductInput } from "../../workers/phase1-foundation/src/domain/catalog";
import { getDailyAnalytics, recordProfileAction } from "../../workers/phase1-foundation/src/domain/analytics";
import { configureBranchCatalog } from "../../workers/phase1-foundation/src/domain/branch-catalogs";
import { saveTrackingSettings } from "../../workers/phase1-foundation/src/domain/owner-features";
import { claimDueScheduleWork, finishScheduleTransition, publishSchedule, saveScheduleDraft } from "../../workers/phase1-foundation/src/domain/schedules";

let platform: PlatformProxy<{ DB: D1Database }>;
let db: D1Database;

async function applyMigration(path: string): Promise<void> {
  const sql = await readFile(path, "utf8");
  for (const statement of sql.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
}

const catalogProduct = (id: string, title: string): CatalogProductInput => ({
  id, productCode: id, title: { en: title, ar: "قهوة" }, options: [], priceMinor: 100,
  visible: true, priceVisible: true,
});

describe("phase 1 domain services against the real local D1 binding", () => {
  beforeAll(async () => {
    platform = await getPlatformProxy({ persist: false, remoteBindings: false });
    db = platform.env.DB;
    await applyMigration("infra/cloudflare/d1/migrations/0001_local_phase1_foundation.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0002_local_phase1_domain_contracts.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0003_local_business_revision.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0004_local_publication_manifest_integrity.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0005_business_plan_entitlements.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0006_owner_branch_contracts.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0007_catalog_artifact_activation.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0009_wifi_leads_entitlements.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0013_catalog_product_descriptions.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0014_staff_lifecycle.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0015_pager_push_subscriptions.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0016_catalog_product_details.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0021_schedule_work_claimed_at.sql");
    await db.prepare(`INSERT INTO businesses (id,name,status,plan_tier,created_at,updated_at)
      VALUES ('b1','Business','active','T2','2026-01-01','2026-01-01')`).run();
    await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,title,slug,language,template_id,created_at,updated_at)
      VALUES ('pg1','b1','main','Business','business','en','profile-default','2026-01-01','2026-01-01')`).run();
    await db.prepare("INSERT INTO page_catalogs (page_id, revision, updated_at) VALUES ('pg1',1,'2026-01-01')").run();
    await db.prepare(`INSERT INTO page_sections(id,page_id,section_kind,position,enabled,content_json,revision,updated_at)
      VALUES ('pg1-profile','pg1','profile-view',0,1,?,1,'2026-01-01')`).bind(JSON.stringify({
      contact: { phone: "+14165550148", whatsapp: "https://wa.me/14165550148" },
      actions: { directions: "https://maps.example.test", reviews: "https://reviews.example.test" },
    })).run();
  });

  afterAll(async () => { await platform?.dispose(); });

  it("rolls back all product replacement effects when concurrent catalog saves lose the same revision", async () => {
    const [first, second] = await Promise.allSettled([
      saveCatalog(db, { businessId: "b1", pageId: "pg1", expectedRevision: 1, updatedAt: "same-time",
        products: [catalogProduct("winner-a", "Winner A")] }),
      saveCatalog(db, { businessId: "b1", pageId: "pg1", expectedRevision: 1, updatedAt: "same-time",
        products: [catalogProduct("loser-b", "Loser B")] }),
    ]);
    expect([first.status, second.status].filter((status) => status === "fulfilled")).toHaveLength(1);
    expect([first.status, second.status].filter((status) => status === "rejected")).toHaveLength(1);
    const products = await db.prepare("SELECT id FROM catalog_products WHERE page_id = 'pg1'").all<{ id: string }>();
    expect(products.results).toHaveLength(1);
    expect(products.results?.[0]?.id).toMatch(/^winner|loser/);
  });

  it("keeps the public catalog immutable and hides draft product and price visibility", async () => {
    await db.prepare("UPDATE page_catalogs SET revision = 1 WHERE page_id = 'pg1'").run();
    await db.prepare("DELETE FROM catalog_products WHERE page_id = 'pg1'").run();
    await saveCatalog(db, { businessId: "b1", pageId: "pg1", expectedRevision: 1, updatedAt: "2026-06-01",
      categories: [{ id: "drinks", title: { en: "Drinks", ar: "مشروبات" } }],
      products: [
        { ...catalogProduct("public-product", "Public"), categoryIds: ["drinks"], statusLabels: { en: "Popular", ar: "رائج" },
          options: [{ id: "size", title: { en: "Size", ar: "الحجم" }, values: ["small", "large"] }] },
        { ...catalogProduct("hidden-product", "Hidden"), visible: false, categoryIds: ["drinks"] },
        { ...catalogProduct("no-price", "No price"), priceVisible: false, categoryIds: ["drinks"] },
      ] });
    const publicSnapshot = await publishCatalog(db, { businessId: "b1", pageId: "pg1", expectedRevision: 2,
      actorId: "staff1", publishedAt: "2026-06-01" });
    expect(publicSnapshot.products.map((product) => product.id)).toEqual(["public-product", "no-price"]);
    expect(publicSnapshot.products.find((product) => product.id === "no-price")).not.toHaveProperty("priceMinor");
    expect(publicSnapshot.categories).toEqual([{ id: "drinks", title: { en: "Drinks", ar: "مشروبات" }, position: 0 }]);
    expect(publicSnapshot.products[0]).toMatchObject({ statusLabels: { en: "Popular", ar: "رائج" }, categoryIds: ["drinks"] });
    await saveCatalog(db, { businessId: "b1", pageId: "pg1", expectedRevision: 2, updatedAt: "2026-06-02",
      products: [catalogProduct("private-edit", "Private edit")] });
    expect(await getPublishedCatalog(db, { businessId: "b1", pageId: "pg1" })).toEqual(publicSnapshot);
  });

  it("records and reports only the canonical business-level daily action aggregate", async () => {
    await recordProfileAction(db, { businessId: "b1", action: "whatsapp", occurredAt: "2026-05-01T23:30:00-02:00" });
    await recordProfileAction(db, { businessId: "b1", action: "whatsapp", occurredAt: "2026-05-02T02:30:00Z" });
    expect(await getDailyAnalytics(db, { businessId: "b1", fromUtcDay: "2026-05-02", throughUtcDay: "2026-05-02" }))
      .toEqual([{ utcDay: "2026-05-02", whatsapp: 2, phone: 0, directions: 0 }]);
  });

  it("publishes revision-fenced schedule work and claims each due transition once", async () => {
    const draft = await saveScheduleDraft(db, { businessId: "b1", pageId: "pg1", actorId: "staff1", id: "notice1",
      kind: "announcement", expectedRevision: 0, expectedGeneration: 0, timezone: "Africa/Cairo", allDay: false,
      localStart: "12:00", localEnd: "13:00", selectedUtcOffset: "+03:00",
      startsAtUtc: "2026-06-01T09:00:00Z", endsAtUtc: "2026-06-01T10:00:00Z",
      draft: { en: "Holiday hours", ar: "ساعات العطلة" }, updatedAt: "2026-05-01T00:00:00Z", idempotencyKey: "save-notice" });
    const published = await publishSchedule(db, { businessId: "b1", pageId: "pg1", actorId: "staff1", id: draft.id,
      expectedRevision: draft.revision, expectedGeneration: draft.generation, operationId: "publish-notice-op",
      publishedAt: "2026-05-01T00:01:00Z", idempotencyKey: "publish-notice" });
    expect(published.state).toBe("scheduled");
    const firstClaim = await claimDueScheduleWork(db, { nowUtc: "2026-06-01T09:00:00Z", limit: 10 });
    expect(firstClaim).toHaveLength(1);
    expect(await claimDueScheduleWork(db, { nowUtc: "2026-06-01T09:00:00Z", limit: 10 })).toHaveLength(0);
    expect(await finishScheduleTransition(db, { workId: firstClaim[0]!.id, generation: published.generation,
      completedAt: "2026-06-01T09:00:01Z", success: true })).toBe(true);
    expect(await finishScheduleTransition(db, { workId: firstClaim[0]!.id, generation: published.generation,
      completedAt: "2026-06-01T09:00:02Z", success: true })).toBe(false);
  });

  it("activates a schedule whose start has already passed when it is published", async () => {
    const draft = await saveScheduleDraft(db, { businessId: "b1", pageId: "pg1", actorId: "staff1", id: "notice-live",
      kind: "announcement", expectedRevision: 0, expectedGeneration: 0, timezone: "Africa/Cairo", allDay: false,
      localStart: "03:00", localEnd: "03:00", selectedUtcOffset: "+03:00",
      startsAtUtc: "2026-05-01T00:00:00Z", endsAtUtc: "2026-05-08T00:00:00Z",
      draft: { en: "Open now", ar: "مفتوح الآن" }, updatedAt: "2026-05-01T00:00:00Z", idempotencyKey: "save-notice-live" });
    const published = await publishSchedule(db, { businessId: "b1", pageId: "pg1", actorId: "staff1", id: draft.id,
      expectedRevision: draft.revision, expectedGeneration: draft.generation, operationId: "publish-notice-live-op",
      publishedAt: "2026-05-01T00:01:00Z", idempotencyKey: "publish-notice-live" });
    expect(published.state).toBe("active");
    expect(await claimDueScheduleWork(db, { nowUtc: "2026-05-01T00:01:00Z", limit: 10 })).toHaveLength(0);
  });

  it("uses half-open UTC overlap checks for overrides and only overlaps offers on shared products", async () => {
    const makeSchedule = (id: string, kind: "availability_override" | "offer", start: string, end: string, draft: unknown) =>
      saveScheduleDraft(db, { businessId: "b1", pageId: "pg1", actorId: "staff1", id, kind,
        expectedRevision: 0, expectedGeneration: 0, timezone: "Africa/Cairo", allDay: false,
        startsAtUtc: start, endsAtUtc: end, draft, updatedAt: "2026-05-01T00:00:00Z", idempotencyKey: `save-${id}` });
    const publish = (id: string, revision: number, generation: number) => publishSchedule(db, {
      businessId: "b1", pageId: "pg1", actorId: "staff1", id, expectedRevision: revision,
      expectedGeneration: generation, operationId: `op-${id}`, publishedAt: "2026-05-01T00:01:00Z", idempotencyKey: `publish-${id}`,
    });

    const override = await makeSchedule("override-a", "availability_override", "2026-07-01T09:00:00Z", "2026-07-01T10:00:00Z", { state: "open" });
    await publish(override.id, override.revision, override.generation);
    const adjacentOverride = await makeSchedule("override-adjacent", "availability_override", "2026-07-01T10:00:00Z", "2026-07-01T11:00:00Z", { state: "closed" });
    await expect(publish(adjacentOverride.id, adjacentOverride.revision, adjacentOverride.generation)).resolves.toMatchObject({ state: "scheduled" });
    const overlappingOverride = await makeSchedule("override-overlap", "availability_override", "2026-07-01T09:30:00Z", "2026-07-01T10:30:00Z", { state: "closed" });
    await expect(publish(overlappingOverride.id, overlappingOverride.revision, overlappingOverride.generation))
      .rejects.toMatchObject({ code: "schedule_overlap", status: 409 });

    await saveCatalog(db, { businessId: "b1", pageId: "pg1", expectedRevision: 3,
      updatedAt: "2026-07-01", products: [catalogProduct("offer-product-a", "A"), catalogProduct("offer-product-b", "B")] });
    const offerA = await makeSchedule("offer-a", "offer", "2026-08-01T09:00:00Z", "2026-08-01T10:00:00Z", { productIds: ["offer-product-a"], discount: { type: "percent", value: 20 } });
    await publish(offerA.id, offerA.revision, offerA.generation);
    const collidingOffer = await makeSchedule("offer-collision", "offer", "2026-08-01T09:30:00Z", "2026-08-01T11:00:00Z", { productIds: ["offer-product-a"], discount: { type: "percent", value: 20 } });
    await expect(publish(collidingOffer.id, collidingOffer.revision, collidingOffer.generation))
      .rejects.toMatchObject({ code: "schedule_overlap", status: 409 });
    const separateOffer = await makeSchedule("offer-b", "offer", "2026-08-01T09:30:00Z", "2026-08-01T11:00:00Z", { productIds: ["offer-product-b"], discount: { type: "percent", value: 20 } });
    await expect(publish(separateOffer.id, separateOffer.revision, separateOffer.generation)).resolves.toMatchObject({ state: "scheduled" });
  });

  it("keeps branch blank, copy, link, and unlink transitions page scoped", async () => {
    await db.prepare(`INSERT INTO business_pages(id,business_id,parent_page_id,page_kind,title,slug,language,template_id,created_at,updated_at)
      VALUES ('branch-catalog-a','b1','pg1','branch','Branch A','branch-catalog-a','en','profile-default','2026-07-01','2026-07-01')`).run();
    await db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES ('branch-catalog-a',1,'2026-07-01')").run();
    await db.prepare(`INSERT INTO businesses(id,name,status,plan_tier,created_at,updated_at)
      VALUES ('b2','Other Business','active','T2','2026-07-01','2026-07-01')`).run();
    await db.prepare(`INSERT INTO business_pages(id,business_id,page_kind,title,slug,language,template_id,created_at,updated_at)
      VALUES ('foreign-catalog','b2','main','Foreign','foreign-catalog','en','profile-default','2026-07-01','2026-07-01')`).run();
    await db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES ('foreign-catalog',1,'2026-07-01')").run();

    await saveCatalogCustomField(db, { businessId: "b1", id: "branch-marker-field", fieldKey: "marker",
      label: { en: "Marker", ar: "علامة" }, valueType: "text", required: false });
    const sourceRevision = (await db.prepare("SELECT revision FROM page_catalogs WHERE page_id='pg1'").first<{ revision: number }>())!.revision;
    await saveCatalog(db, { businessId: "b1", pageId: "pg1", expectedRevision: sourceRevision, updatedAt: "2026-07-01",
      categories: [{ id: "branch-source-category", title: { en: "Source", ar: "المصدر" } }],
      products: [{ ...catalogProduct("branch-source-product", "Source product"), categoryIds: ["branch-source-category"],
        customFields: { marker: "preserved" } }] });

    const visibleBeforeLink = await getCatalog(db, { businessId: "b1", pageId: "branch-catalog-a" });
    expect(visibleBeforeLink).toMatchObject({ revision: 1, products: [] });

    await expect(configureBranchCatalog(db, { businessId: "b1", pageId: "branch-catalog-a", actorId: "staff1", expectedRevision: 1,
      mode: "link", sourcePageId: "foreign-catalog", updatedAt: "2026-07-01" }))
      .rejects.toMatchObject({ code: "catalog_source_not_found", status: 404 });
    await configureBranchCatalog(db, { businessId: "b1", pageId: "branch-catalog-a", actorId: "staff1", expectedRevision: 1,
      mode: "link", sourcePageId: "pg1", updatedAt: "2026-07-01" });
    expect(await db.prepare("SELECT source_page_id FROM branch_catalog_links WHERE page_id='branch-catalog-a'")
      .first<{ source_page_id: string }>()).toEqual({ source_page_id: "pg1" });

    const linked = await getCatalog(db, { businessId: "b1", pageId: "branch-catalog-a" });
    expect(linked).toMatchObject({ pageId: "branch-catalog-a", revision: 2,
      products: [{ id: "branch-source-product", title: { en: "Source product", ar: "قهوة" },
        categoryIds: ["branch-source-category"], customFields: { marker: "preserved" } }] });

    const unlinked = await configureBranchCatalog(db, { businessId: "b1", pageId: "branch-catalog-a", actorId: "staff1", expectedRevision: linked!.revision,
      mode: "unlink", updatedAt: "2026-07-01" });
    expect(unlinked.mode).toBe("independent");
    expect(await db.prepare("SELECT page_id FROM branch_catalog_links WHERE page_id='branch-catalog-a'").first()).toBeNull();
    const unlinkedCatalog = await getCatalog(db, { businessId: "b1", pageId: "branch-catalog-a" });
    expect(unlinkedCatalog).toMatchObject({ revision: unlinked.revision,
      products: [{ productCode: "branch-source-product", customFields: { marker: "preserved" } }] });

    const blank = await configureBranchCatalog(db, { businessId: "b1", pageId: "branch-catalog-a", actorId: "staff1", expectedRevision: unlinkedCatalog!.revision,
      mode: "blank", updatedAt: "2026-07-01" });
    expect(await getCatalog(db, { businessId: "b1", pageId: "branch-catalog-a" })).toMatchObject({ revision: blank.revision, products: [] });
    const copied = await configureBranchCatalog(db, { businessId: "b1", pageId: "branch-catalog-a", actorId: "staff1", expectedRevision: blank.revision,
      mode: "copy", sourcePageId: "pg1", updatedAt: "2026-07-01" });
    const copiedCatalog = await getCatalog(db, { businessId: "b1", pageId: "branch-catalog-a" });
    expect(copiedCatalog).toMatchObject({ revision: copied.revision,
      products: [{ productCode: "branch-source-product", customFields: { marker: "preserved" } }] });
    expect(copiedCatalog!.products[0]!.id).not.toBe("branch-source-product");

    await configureBranchCatalog(db, { businessId: "b1", pageId: "branch-catalog-a", actorId: "staff1", expectedRevision: copiedCatalog!.revision,
      mode: "link", sourcePageId: "pg1", updatedAt: "2026-07-02" });
    const relinked = await getCatalog(db, { businessId: "b1", pageId: "branch-catalog-a" });
    expect(relinked).toMatchObject({ revision: copied.revision + 1,
      products: [{ id: "branch-source-product", customFields: { marker: "preserved" } }] });
    expect((await db.prepare("SELECT id FROM catalog_products WHERE page_id='branch-catalog-a'").all<{ id: string }>()).results?.map((row) => row.id))
      .toEqual(copiedCatalog!.products.map((product) => product.id));
    const sourceAfterTransitions = await getCatalog(db, { businessId: "b1", pageId: "pg1" });
    expect(sourceAfterTransitions).toMatchObject({ products: [{ id: "branch-source-product", customFields: { marker: "preserved" } }] });
  });

  it("validates and persists typed catalog option fields and combined tracking caps", async () => {
    await saveCatalogOptionGroup(db, { businessId: "b1", id: "heat-levels", name: "Heat levels", options: [
      { value: "mild", label: { en: "Mild", ar: "خفيف" } }, { value: "hot", label: { en: "Hot", ar: "حار" } },
    ] });
    await saveCatalogCustomField(db, { businessId: "b1", id: "heat-field", fieldKey: "heat", label: { en: "Heat", ar: "الحرارة" },
      valueType: "select", optionGroupId: "heat-levels", required: true });
    await saveCatalogCustomField(db, { businessId: "b1", id: "vegan-field", fieldKey: "vegan", label: { en: "Vegan", ar: "نباتي" },
      valueType: "boolean", required: false });
    const current = await db.prepare("SELECT revision FROM page_catalogs WHERE page_id='pg1'").first<{ revision: number }>();
    const products: CatalogProductInput[] = Array.from({ length: 5 }, (_, index) => ({
      ...catalogProduct(`typed-product-${index}`, "Typed product"), customFields: { heat: "mild", vegan: true },
    }));
    const saved = await saveCatalog(db, { businessId: "b1", pageId: "pg1", expectedRevision: current!.revision,
      updatedAt: "2026-09-01", products });
    expect(saved.products[0]?.customFields).toEqual({ heat: "mild", vegan: true });
    await expect(saveCatalog(db, { businessId: "b1", pageId: "pg1", expectedRevision: saved.revision,
      updatedAt: "2026-09-02", products: [{ ...products[0]!, customFields: { heat: "very-hot" } }] }))
      .rejects.toMatchObject({ code: "invalid_catalog_custom_fields", status: 400 });

    const eligible = await db.prepare("SELECT id FROM catalog_products WHERE page_id='pg1' AND visible=1 ORDER BY id LIMIT 10")
      .all<{ id: string }>();
    const productIds = (eligible.results ?? []).map((row) => row.id);
    const settings = await saveTrackingSettings(db, { businessId: "b1", pageId: "pg1", expectedRevision: 0,
      actions: ["whatsapp", "phone", "directions", "reviews", "catalog"], productIds: productIds.slice(0, 5), updatedAt: "2026-09-03" });
    expect(settings.actions.length + settings.productIds.length).toBe(10);
    await expect(saveTrackingSettings(db, { businessId: "b1", pageId: "pg1", expectedRevision: settings.revision,
      actions: settings.actions, productIds: [...settings.productIds, productIds[5] ?? "not-eligible"], updatedAt: "2026-09-04" }))
      .rejects.toMatchObject({ code: "tracking_selection_limit", status: 400 });
  });
});
