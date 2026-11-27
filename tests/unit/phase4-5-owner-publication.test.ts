import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOwnerPublicationCandidate } from "../../workers/phase1-foundation/src/owner-service/publication";
import { buildActivePagesExport } from "../../workers/phase1-foundation/src/publication/static-pages/source";
import { handleOwnerRoute } from "../../workers/phase1-foundation/src/owner-service/routes";
import { buildOwnerPagesProject } from "../../workers/phase1-foundation/src/owner-service/publication-hooks";
import { handleAdmin } from "../../workers/phase1-foundation/src/admin";
import { buildPublicationManifest, hashSerializedManifest } from "../../workers/phase1-foundation/src/publication/manifest";
import { serializePublicationSnapshot, type PublicationSnapshotInput } from "../../workers/phase1-foundation/src/publication-snapshot";
import { renderPublicationHtml } from "../../workers/phase1-foundation/src/publication/renderer";
import type { D1Database, D1PreparedStatement, D1Result, Env, R2Bucket } from "../../workers/phase1-foundation/src";
import { buildPagesProjectSnapshot, createPagesPromotionProvider, type PagesPromotionProvider, type PagesPromotionResult } from "../../workers/phase1-foundation/src/publication/static-pages/promotion";

const databases: DatabaseSync[] = [];
const businessId = "publication-business";
const pageId = "publication-page";
const owner = { issuer: "https://access.example", subject: "owner-subject" };
const staff = { issuer: "https://access.example", subject: "staff-subject" };
const adminIdentity = { subject: "staff-subject", active: true, globalCapabilities: ["publish"], businessCapabilities: {} };
const revisions = { draft: 0, page: 0, grant: 0, assignment: 0 };

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

describe("Phase 4.5 owner publication candidates", () => {
  it("publishes staff-selected template and palette into canonical and alias static HTML", async () => {
    const database = seededDatabase();
    const env = ownerEnvironment(database);
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('old-profile',?,'canonical','now'),('historic-profile',?,'alias','now')")
      .run(pageId, pageId);
    const staffEditor = { ...adminIdentity, globalCapabilities: ["edit", "publish"] };
    const draft = await handleAdmin(new Request(`https://admin.example.test/admin/businesses/${businessId}/draft`, {
      method: "PUT",
      headers: { "content-type": "application/json", "idempotency-key": "profile-design-save-01" },
      body: JSON.stringify({
        pageId,
        expectedBusinessRevision: 0,
        expectedPageRevision: 0,
        page: { template: "retail", paletteId: "berry", slug: "selected-profile" },
        sections: [{ id: "section-contact", key: "contact", title: "Contact", position: 0, enabled: true, kind: "contact", content: { phone: "+15550000001", email: "hello@example.test" } }],
      }),
    }), env, staffEditor);
    expect(draft.status).toBe(200);
    expect(database.prepare("SELECT template,palette_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ template: "retail", palette_id: "berry" });
    expect(database.prepare("SELECT slug,kind FROM slug_registry WHERE page_id=? ORDER BY slug").all(pageId)).toEqual([
      { slug: "historic-profile", kind: "alias" },
      { slug: "old-profile", kind: "alias" },
      { slug: "selected-profile", kind: "canonical" },
    ]);

    const provider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "profile-design", previewDeploymentId: "profile-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 3 },
      previewStatus: { status: "prepared", promotionId: "profile-design", previewDeploymentId: "profile-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 3 },
      production: { status: "delivered", promotionId: "profile-design", deploymentId: "profile-production", verifiedRouteCount: 3 },
    });
    const published = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "profile-design-publish-01" },
      body: JSON.stringify({ businessId, expectedRevisions: { draft: 0, page: 1, grant: 0, assignment: 0 } }),
    });
    expect(published.status).toBe(200);
    const publicationId = String((await responseBody(published)).publicationId);
    expect(publicationId).not.toBe("undefined");
    const snapshot = JSON.parse((database.prepare("SELECT snapshot_json FROM page_publications WHERE id=?").get(publicationId) as { snapshot_json: string }).snapshot_json);
    expect(snapshot.page).toMatchObject({ template: "retail", paletteId: "berry" });

    const exported = await buildActivePagesExport({ db: sqliteD1(database), publicMedia: env.NEXTAP_PUBLIC_MEDIA!, businessId });
    expect(exported.publications).toHaveLength(1);
    const artifact = exported.publications[0];
    expect(artifact).toMatchObject({ canonicalSlug: "selected-profile", aliasSlugs: ["historic-profile", "old-profile"] });
    expect(artifact.html).toContain('data-profile-template="retail"');
    expect(artifact.html).toContain('#public-profile-view[data-profile-template="retail"] .profile-content-services { border-block: 1px solid var(--profile-border); }');
    expect(artifact.html).toContain("--profile-background: #FFFCFD");
    expect(artifact.html).toContain("--profile-surface: #F7EEF2");
    expect(artifact.html).toContain("--profile-text: #2B1C25");
    expect(artifact.html).toContain("--profile-accent: #812C50");
    expect(artifact.html).toContain("--profile-border: #DDC4D0");
    expect(artifact.canonicalSlug).not.toBe(artifact.aliasSlugs[0]);
    expect(artifact.canonicalSlug).not.toBe(artifact.aliasSlugs[1]);
    const pagesProject = await buildPagesProjectSnapshot([artifact], exported.recoveryHtml);
    const htmlByPath = new Map(pagesProject.artifacts
      .filter((item) => item.path.startsWith("pages/"))
      .map((item) => [item.path, new TextDecoder().decode(item.bytes)]));
    expect(htmlByPath.get("pages/selected-profile")).toBe(artifact.html);
    expect(htmlByPath.get("pages/historic-profile")).toBe(artifact.html);
    expect(htmlByPath.get("pages/old-profile")).toBe(artifact.html);
  });

  it("correlates redacted route publication logs and keeps unrelated page artifacts out", async () => {
    const database = seededDatabase();
    const env = ownerEnvironment(database);
    addBranchPage(database);
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-branch','publication-branch','canonical','now')").run();
    const provider = createPagesPromotionProvider({
      accountId: "account-test",
      projectName: "project-test",
      apiToken: "provider-secret-fixture",
      publicOrigin: "https://production.pages.test",
      assertLease: async () => true,
      sleep: async () => undefined,
      fetch: createPublicationProviderFetch(),
    });
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const publish = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-log-contract" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    const pending = await responseBody(publish);
    const status = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);
    expect(status.status).toBe(200);
    expect(await responseBody(status)).toMatchObject({ status: "delivered", operationId: pending.operationId, candidateId: pending.candidateId });

    const records = info.mock.calls.flatMap(([value]) => {
      if (typeof value !== "string") return [];
      try {
        const record = JSON.parse(value) as Record<string, unknown>;
        return record.subsystem === "publication" ? [record] : [];
      } catch {
        return [];
      }
    });
    const events = records.filter((record) => record.operationId === pending.operationId
      && record.candidateId === pending.candidateId && record.pageId === pageId);
    const byEvent = (event: string) => events.find((record) => record.event === event);
    const build = byEvent("owner_publication_build_completed");
    const verification = byEvent("owner_publication_candidate_verification_completed");
    const promotion = byEvent("owner_publication_promotion_completed");
    expect(build).toMatchObject({ outcome: "built", pageRevision: expect.any(Number) });
    expect(verification).toMatchObject({ outcome: "prepared", phase: "preview", expectedRouteCount: 1 });
    expect(promotion).toMatchObject({ outcome: "delivered", phase: "production", verifiedRouteCount: 1 });

    const providerBoundaries = events.filter((record) => record.event === "owner_publication_provider_artifacts_prepared"
      || record.event === "owner_publication_provider_upload_started");
    const previewBoundaries = providerBoundaries.filter((record) => record.phase === "preview");
    expect(previewBoundaries.length).toBeGreaterThan(0);
    expect(new Set(previewBoundaries.map((record) => record.requestId)).size).toBe(1);
    const lifecycleRecords = [build, verification, promotion];
    for (const record of [...lifecycleRecords, ...previewBoundaries.filter((item) => typeof item.event === "string" && item.event.endsWith("artifacts_prepared"))]) {
      const artifactIds = record?.artifactIds as { category?: string }[] | undefined;
      expect(artifactIds, JSON.stringify(events)).toEqual(expect.arrayContaining([expect.objectContaining({ category: "page_html" })]));
      expect(artifactIds?.filter((artifact) => artifact.category === "page_html")).toHaveLength(1);
    }
    for (const upload of previewBoundaries.filter((item) => typeof item.event === "string" && item.event.endsWith("upload_started"))) {
      expect(upload.artifactCount).toBe(build?.artifactCount);
    }
    const verifiedProduction = events.find((record) => record.event === "owner_publication_provider_verification_completed" && record.phase === "production");
    expect(verifiedProduction).toMatchObject({ requestId: expect.any(String), verified: true, expectedRouteCount: 1, observedRouteCount: 1 });
    expect(events.some((record) => record.event === "owner_publication_provider_route_hash_checked"
      && record.phase === "production" && record.expectedHashEqualsObserved === true)).toBe(true);
    expect(JSON.stringify(events)).not.toContain("publication-main");
    expect(JSON.stringify(events)).not.toContain("publication-branch");
    expect(JSON.stringify(events)).not.toContain("owner@example.test");
    expect(JSON.stringify(events)).not.toContain("provider-secret-fixture");
    expect(JSON.stringify(events)).not.toContain("<html");
    expect(JSON.stringify(events)).not.toMatch(/[a-f0-9]{64}/);
  });

  it("previews and promotes a rollback of the managed project and resumes its durable production receipt", async () => {
    const database = seededDatabase();
    const env = ownerEnvironment(database);
    await seedRollbackPublications(database, env);
    const promotions = rollbackProvider();
    const request = () => new Request(`https://admin.example.test/admin/businesses/${businessId}/pages/${pageId}/publications/old-publication`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": "rollback-route-key" },
      body: JSON.stringify({ expectedPublicationId: "current-publication", expectedVersion: 2 }),
    });

    const first = await handleAdmin(request(), env, adminIdentity, promotions.provider);
    const firstBody = await responseBody(first);
    expect(first.status, JSON.stringify(firstBody)).toBe(202);
    expect(firstBody).toMatchObject({ status: "production_pending", publicationId: expect.any(String) });
    expect(promotions.previewInputs[0].expectedRoutes.map((route) => route.path)).toEqual(expect.arrayContaining([
      "/b/managed-old", "/b/managed-old-alias",
    ]));
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: expect.any(String) });
    expect(database.prepare("SELECT action FROM audit_events WHERE action='publication.rolled_back'").get())
      .toEqual({ action: "publication.rolled_back" });

    const retried = await handleAdmin(request(), env, adminIdentity, promotions.provider);
    expect(retried.status).toBe(200);
    expect(await responseBody(retried)).toMatchObject({ status: "delivered" });
    expect(promotions.previewInputs).toHaveLength(1);
    expect(promotions.productionCalls).toBe(1);
    expect(database.prepare("SELECT result_json FROM operation_receipts WHERE operation='publication.rollback'").get())
      .toMatchObject({ result_json: expect.stringContaining('"status":"delivered"') });
  });

  it("leaves the active publication and releases its lease when rollback preview fails", async () => {
    const database = seededDatabase();
    const env = ownerEnvironment(database);
    await seedRollbackPublications(database, env);
    const promotions = rollbackProvider({
      prepareResult: { status: "failed", promotionId: "rollback-preview-failed", errorCode: "preview_build_failed" },
    });
    const request = () => new Request(`https://admin.example.test/admin/businesses/${businessId}/pages/${pageId}/publications/old-publication`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": "rollback-preview-failure" },
      body: JSON.stringify({ expectedPublicationId: "current-publication", expectedVersion: 2 }),
    });

    const response = await handleAdmin(request(), env, adminIdentity, promotions.provider);

    expect(response.status).toBe(503);
    expect(await responseBody(response)).toMatchObject({ error: "rollback_unavailable", phase: "preview", status: "failed" });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: "current-publication" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE id LIKE 'rollback_%'").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM operation_receipts WHERE operation='publication.rollback'").get()?.count)).toBe(0);
    expect(database.prepare("SELECT state,operation_id,last_terminal_status FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "idle", operation_id: null, last_terminal_status: "failed" });
    expect(promotions.productionCalls).toBe(0);
  });

  it("restores the pointer after production failure and resumes uncertain compensation preview", async () => {
    const database = seededDatabase();
    const env = ownerEnvironment(database);
    await seedRollbackPublications(database, env);
    let prepareCalls = 0;
    let productionCalls = 0;
    let compensationPreviewStatusCalls = 0;
    const provider: PagesPromotionProvider = {
      isProductionConfigured: () => true,
      async prepare(input) {
        prepareCalls += 1;
        if (prepareCalls === 1) {
          return { status: "prepared", promotionId: "rollback-candidate", previewDeploymentId: "candidate-preview", verifiedRouteCount: input.expectedRoutes.length };
        }
        return { status: "in_progress", promotionId: "restore-promotion", previewDeploymentId: "restore-preview", verifiedRouteCount: 0 };
      },
      async promoteProduction(input) {
        productionCalls += 1;
        return productionCalls === 1
          ? { status: "failed", promotionId: "rollback-candidate", deploymentId: "candidate-production", errorCode: "production_failed" }
          : { status: "delivered", promotionId: "restore-promotion", deploymentId: "restore-production", verifiedRouteCount: input.expectedRoutes.length };
      },
      async getStatus(input) {
        if (input.phase === "preview") {
          compensationPreviewStatusCalls += 1;
          return { status: "prepared", promotionId: "restore-promotion", previewDeploymentId: "restore-preview", verifiedRouteCount: input.expectedRoutes.length };
        }
        return { status: "failed", promotionId: "rollback-candidate", deploymentId: "candidate-production", errorCode: "production_failed" };
      },
    };
    const request = () => new Request(`https://admin.example.test/admin/businesses/${businessId}/pages/${pageId}/publications/old-publication`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": "rollback-compensation-resume" },
      body: JSON.stringify({ expectedPublicationId: "current-publication", expectedVersion: 2 }),
    });

    const first = await handleAdmin(request(), env, adminIdentity, provider);
    const pending = await responseBody(first);
    expect(first.status).toBe(202);
    expect(pending).toMatchObject({ status: "compensation_pending", compensationPreviewDeploymentId: "restore-preview" });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: "current-publication" });
    expect(database.prepare("SELECT state,operation_id,last_terminal_status FROM pages_target_lease WHERE target_id=1").get())
      .toMatchObject({ state: "active", operation_id: expect.any(String) });

    const retried = await handleAdmin(request(), env, adminIdentity, provider);
    expect(retried.status).toBe(503);
    expect(await responseBody(retried)).toMatchObject({ error: "publication_failed", status: "compensated", publicationId: "current-publication" });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: "current-publication" });
    expect(database.prepare("SELECT state,operation_id,last_terminal_status FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "idle", operation_id: null, last_terminal_status: "failed" });
    expect(database.prepare("SELECT result_json FROM operation_receipts WHERE operation='publication.rollback'").get())
      .toMatchObject({ result_json: expect.stringContaining('"status":"compensated"') });
    expect(prepareCalls).toBe(2);
    expect(compensationPreviewStatusCalls).toBe(1);
    expect(productionCalls).toBe(2);
  });

  it("atomically records the page-scoped core and owner-overlay snapshot, intent, receipt, and audit", async () => {
    const database = seededDatabase();
    saveCoreAndOwnerOverlay(database);
    addBranchPage(database);

    const result = await createCandidate(sqliteD1(database));
    if (!result.ok) throw new Error(`candidate_result:${result.code}`);

    expect(result).toMatchObject({ ok: true, candidateId: expect.any(String), replayed: false });
    if (!result.ok) throw new Error("owner publication candidate was not created");
    const candidate = database.prepare("SELECT business_id,page_id,business_revision,page_revision,snapshot_json,status FROM publication_candidates WHERE id=?")
      .get(result.candidateId) as Record<string, unknown>;
    const snapshot = JSON.parse(String(candidate.snapshot_json));
    expect(candidate).toMatchObject({ business_id: businessId, page_id: pageId, business_revision: 0, page_revision: 0, status: "pending_artifacts" });
    expect(snapshot.sections).toMatchObject([
      { kind: "contact", position: 0, content: { phone: "+15550000002", email: "hello@example.test" } },
    ]);
    expect(snapshot.sections).toHaveLength(1);
    expect(JSON.stringify(snapshot)).not.toContain("branch-only content");
    expect(database.prepare("SELECT content_json FROM owner_page_drafts WHERE page_id='publication-branch'").get())
      .toMatchObject({ content_json: JSON.stringify({ note: "branch-only content" }) });
    expect(database.prepare("SELECT candidate_id,draft_revision,grant_revision,assignment_revision,created_by_subject FROM owner_publication_intents WHERE candidate_id=?")
      .get(result.candidateId)).toMatchObject({ candidate_id: result.candidateId, draft_revision: 0, grant_revision: 0, assignment_revision: 0, created_by_subject: owner.subject });
    expect(database.prepare("SELECT actor_subject,operation,idempotency_key,entity_id FROM owner_operation_receipts")
      .get()).toMatchObject({ actor_subject: owner.subject, operation: "owner.create_publication_candidate", idempotency_key: "publish-key-1", entity_id: result.candidateId });
    expect(database.prepare("SELECT action,entity_type,entity_id,details_json FROM audit_events WHERE entity_id=?")
      .get(result.candidateId)).toMatchObject({ action: "owner.publication_candidate_created", entity_type: "publication_candidate", entity_id: result.candidateId });
    expect(JSON.stringify(database.prepare("SELECT details_json FROM audit_events WHERE entity_id=?").get(result.candidateId)))
      .not.toContain("+15550000002");
  });

  it("replays a matching idempotency key and rejects a changed request without extra records", async () => {
    const database = seededDatabase();
    const db = sqliteD1(database);
    const first = await createCandidate(db);
    const replay = await createCandidate(db);
    expect(first).toMatchObject({ ok: true });
    expect(replay).toMatchObject({ ...first, replayed: true });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_publication_intents").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.publication_candidate_created'").get()?.count)).toBe(1);

    const conflict = await createCandidate(db, { idempotencyKey: "publish-key-1", expectedRevisions: { ...revisions, draft: 1 } });
    expect(conflict).toEqual({ ok: false, code: "idempotency_conflict" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(1);
  });

  it("allows only one pending candidate for the same page revision", async () => {
    const database = seededDatabase();
    const first = await createCandidate(sqliteD1(database));
    const second = await createCandidate(sqliteD1(database), { idempotencyKey: "publish-key-2" });

    expect(first).toMatchObject({ ok: true });
    expect(second).toEqual({ ok: false, code: "publication_in_progress" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(1);
  });

  it("rolls back every candidate record when the D1 batch fails partway through", async () => {
    const database = seededDatabase();
    const result = await createCandidate(sqliteD1(database, { failAfterStatement: 1 }));

    expect(result).toEqual({ ok: false, code: "storage_unavailable" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_publication_intents").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.publication_candidate_created'").get()?.count)).toBe(0);
  });

  it("rejects activation preparation if the business revision changes before the candidate batch", async () => {
    const database = seededDatabase();
    const result = await createCandidate(sqliteD1(database, {
      beforeBatch: () => database.prepare("UPDATE businesses SET draft_revision=1 WHERE id=?").run(businessId),
    }));

    expect(result).toEqual({ ok: false, code: "revision_conflict" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_publication_intents").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
  });

  it.each([
    ["owner service disabled", (database: DatabaseSync) => database.prepare("UPDATE owner_service_settings SET enabled=0 WHERE business_id=?").run(businessId), owner, "service_disabled"],
    ["owner identity revoked", (database: DatabaseSync) => database.prepare("UPDATE owner_identities SET active=0 WHERE subject=?").run(owner.subject), owner, "identity_inactive"],
    ["owner membership revoked", (database: DatabaseSync) => database.prepare("UPDATE owner_memberships SET active=0 WHERE id='owner-membership'").run(), owner, "membership_inactive"],
    ["staff publish capability missing", () => undefined, staff, "forbidden"],
  ] as const)("denies publication when %s without partial writes", async (_scenario, change, identity, code) => {
    const database = seededDatabase({ staff: identity === staff });
    change(database);
    const result = await createCandidate(sqliteD1(database), { identity });
    expect(result).toEqual({ ok: false, code });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_publication_intents").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action LIKE 'owner.publication.%'").get()?.count)).toBe(0);
  });

  it("rejects stale owner revisions and preserves the existing draft", async () => {
    const database = seededDatabase();
    database.prepare("UPDATE owner_page_drafts SET revision=1,content_json=? WHERE page_id=?")
      .run(JSON.stringify({ sections: [{ sectionId: "section-contact", content: { phone: "+15550000003" } }] }), pageId);
    const before = database.prepare("SELECT revision,content_json FROM owner_page_drafts WHERE page_id=?").get(pageId);

    const result = await createCandidate(sqliteD1(database));

    expect(result).toEqual({ ok: false, code: "revision_conflict" });
    expect(database.prepare("SELECT revision,content_json FROM owner_page_drafts WHERE page_id=?").get(pageId)).toEqual(before);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
  });

  it("rejects an oversized UTF-8 candidate while preserving the owner draft", async () => {
    const database = seededDatabase();
    const longContent = JSON.stringify({ note: "é".repeat(30_000) });
    for (const [index, kind] of ["hero", "about", "hours", "quick_actions", "social"].entries()) {
      database.prepare(`INSERT INTO page_sections
        (id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at)
        VALUES (?,?,?, ?,?,1,?,?, 'now','now')`)
        .run(`large-section-${index}`, pageId, `large-${index}`, kind, index + 1, kind, longContent);
    }
    const before = database.prepare("SELECT revision,content_json FROM owner_page_drafts WHERE page_id=?").get(pageId);

    const result = await createCandidate(sqliteD1(database));

    expect(result).toEqual({ ok: false, code: "too_large" });
    expect(database.prepare("SELECT revision,content_json FROM owner_page_drafts WHERE page_id=?").get(pageId)).toEqual(before);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_publication_intents").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
  });

  it("returns pending and recovers a delivered Pages promotion from the durable receipt", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const provider = queuedPromotion({
      prepare: { status: "in_progress", promotionId: "promotion-1", previewDeploymentId: "preview-1", verifiedRouteCount: 0 },
      previewStatus: { status: "prepared", promotionId: "promotion-1", previewDeploymentId: "preview-1", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      production: { status: "delivered", promotionId: "promotion-1", deploymentId: "production-1" },
    });
    const env = ownerEnvironment(database);
    const publish = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-1" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    expect(publish.status).toBe(202);
    const pending = await responseBody(publish);
    expect(pending).toMatchObject({ ok: true, candidateId: expect.any(String), operationId: expect.any(String), status: "in_progress", promotionId: "promotion-1" });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: null });
    expect(database.prepare("SELECT result_json FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.create_publication_candidate'").get(owner.subject))
      .toMatchObject({ result_json: expect.stringContaining('"status":"preview_pending"') });

    const status = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);
    expect(status.status).toBe(200);
    const delivered = await responseBody(status);
    expect(delivered).toMatchObject({ ok: true, candidateId: pending.candidateId, operationId: pending.operationId, status: "delivered", publicationId: expect.any(String) });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: delivered.publicationId });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE id=?").get(String(delivered.publicationId))?.count)).toBe(1);
    const receipt = database.prepare("SELECT operation_id,entity_id,result_json FROM owner_operation_receipts WHERE actor_subject=?").get(owner.subject);
    expect(receipt).toMatchObject({ entity_id: pending.candidateId, result_json: expect.stringContaining('"status":"delivered"') });
    const afterRestart = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, ownerEnvironment(database), owner, queuedPromotion({
      prepare: { status: "failed", promotionId: "unused" },
      previewStatus: { status: "failed", promotionId: "unused" },
      production: { status: "failed", promotionId: "unused" },
    }));
    expect(afterRestart.status).toBe(200);
    expect(await responseBody(afterRestart)).toMatchObject({ status: "delivered", publicationId: delivered.publicationId });
    expect(provider.prepareCalls).toBe(1);
    expect(provider.statusCalls).toBe(1);
    expect(provider.productionCalls).toBe(1);
  });

  it("resumes verification for the active candidate after a newer draft is saved", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const promotionResults: Parameters<typeof queuedPromotion>[0] = {
      prepare: { status: "prepared", promotionId: "promotion-after-draft", previewDeploymentId: "preview-after-draft", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "promotion-after-draft", previewDeploymentId: "preview-after-draft", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      production: { status: "in_progress", promotionId: "promotion-after-draft", deploymentId: "production-after-draft", verifiedRouteCount: 0 },
    };
    const provider = queuedPromotion(promotionResults);
    const env = ownerEnvironment(database);
    const publish = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-newer-draft" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    expect(publish.status).toBe(202);
    const pending = await responseBody(publish);
    expect(pending).toMatchObject({ status: "in_progress", candidateId: expect.any(String), operationId: expect.any(String) });
    const activePublicationId = `pub_${String(pending.candidateId)}`;
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: activePublicationId });

    database.prepare("UPDATE business_pages SET draft_revision=9 WHERE id=?").run(pageId);
    promotionResults.production = {
      status: "delivered",
      promotionId: "promotion-after-draft",
      deploymentId: "production-after-draft",
      verifiedRouteCount: 1,
    };

    const status = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);

    expect(status.status).toBe(200);
    expect(await responseBody(status)).toMatchObject({
      status: "delivered",
      operationId: pending.operationId,
      publicationId: activePublicationId,
    });
    expect(database.prepare("SELECT draft_revision,published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ draft_revision: 9, published_publication_id: activePublicationId });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id=?").get(pageId)?.count)).toBe(1);
    const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE operation_id=?")
      .get(String(pending.operationId)) as { result_json: string };
    expect(JSON.parse(receipt.result_json)).toMatchObject({ status: "delivered", productionVerifiedRouteCount: 1 });
    expect(JSON.parse(receipt.result_json)).not.toHaveProperty("pendingReason");
    expect(provider.statusCalls).toBe(1);
    expect(provider.productionCalls).toBe(1);
  });

  it("rebuilds an active publication with dimension-suffixed manifest media after isolate restart", async () => {
    const database = seededDatabase();
    const env = ownerEnvironment(database);
    const publicationId = "pub_media-recovery";
    const candidateId = "media-recovery";
    const mediaKey = `public/media/${candidateId}/attempt-a/${"a".repeat(64)}-150.webp` as `public/media/${string}.${string}`;
    const mediaBytes = new TextEncoder().encode("published image bytes");
    const mediaReference = { sourceMediaId: "source-media", slot: "coverMediaId", publicKey: mediaKey };
    const snapshot: PublicationSnapshotInput = {
      business: { id: businessId, name: "Fixture", category: "services", status: "active" },
      page: { id: pageId, businessId, pageType: "main", template: "professional", has_menu: false, slug: "publication-main" },
      sections: [{ key: "hero", kind: "hero", title: "", position: 0, enabled: true,
        content: { coverMediaId: "source-media", language: "en", tagline: "Published" } }],
    };
    const snapshotJson = serializePublicationSnapshot(snapshot);
    const persistedSnapshot = JSON.parse(snapshotJson) as PublicationSnapshotInput;
    const html = renderPublicationHtml(persistedSnapshot, {
      mediaBaseUrl: "https://media.example.test",
      mediaReferences: [mediaReference],
    });
    const htmlBytes = new TextEncoder().encode(html);
    const htmlKey = `public/publications/${candidateId}/attempt/index.html`;
    const manifest = await buildPublicationManifest({
      identity: { candidateId, publicationId, publicationVersion: 1 },
      htmlKey,
      htmlBytes,
      media: [{ key: mediaKey, bytes: mediaBytes, contentType: "image/webp", sourceMediaIds: ["source-media"] }],
    });
    const serializedManifest = await hashSerializedManifest(manifest);
    await env.NEXTAP_PUBLIC_MEDIA.put(htmlKey, htmlBytes, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
    await env.NEXTAP_PUBLIC_MEDIA.put(mediaKey, mediaBytes, { httpMetadata: { contentType: "image/webp" } });
    database.prepare(`INSERT INTO page_publications
      (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
      VALUES (?,?,1,?,?,?,?,?,'now','now')`)
      .run(publicationId, pageId, snapshotJson, htmlKey, serializedManifest.manifestJson,
        serializedManifest.manifestSha256, owner.subject);
    database.prepare("UPDATE business_pages SET published_publication_id=?,is_active=1 WHERE id=?")
      .run(publicationId, pageId);
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')")
      .run(pageId);

    const project = await buildOwnerPagesProject(env, {
      pageId,
      publicationId,
      snapshot: persistedSnapshot,
      html: "",
      mediaReferences: [],
    });

    expect(project?.expectedRoutes).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: "/b/publication-main", contentType: "text/html; charset=utf-8" }),
    ]));
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: publicationId });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id=?").get(pageId)?.count)).toBe(1);
  });

  it("builds owner candidate artifacts without unchanged active branch artifacts", async () => {
    const database = seededDatabase();
    const env = ownerEnvironment(database);
    const branchPageId = `${pageId}-branch`;
    const branchPublicationId = "publication-unchanged-branch";
    const branchSnapshot: PublicationSnapshotInput = {
      business: { id: businessId, name: "Fixture", category: "services", status: "active" },
      page: { id: branchPageId, businessId, pageType: "branch", template: "professional", has_menu: false, slug: "publication-branch" },
      sections: [],
    };
    const branchHtml = new TextEncoder().encode("<html><body>Unchanged branch</body></html>");
    const branchHtmlKey = `public/publications/${branchPublicationId}/index.html`;
    const branchManifest = await buildPublicationManifest({
      identity: { candidateId: branchPublicationId, publicationId: branchPublicationId, publicationVersion: 1 },
      htmlKey: branchHtmlKey,
      htmlBytes: branchHtml,
      media: [],
    });
    const branchSerializedManifest = await hashSerializedManifest(branchManifest);
    await env.NEXTAP_PUBLIC_MEDIA.put(branchHtmlKey, branchHtml, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
    database.prepare("INSERT INTO business_pages (id,business_id,page_type,branch_name,template,created_at,updated_at) VALUES (?,?,'branch','Branch','professional','now','now')")
      .run(branchPageId, businessId);
    database.prepare(`INSERT INTO page_publications
      (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
      VALUES (?,?,1,?,?,?,?,?,'now','now')`)
      .run(branchPublicationId, branchPageId, serializePublicationSnapshot(branchSnapshot), branchHtmlKey,
        branchSerializedManifest.manifestJson, branchSerializedManifest.manifestSha256, owner.subject);
    database.prepare("UPDATE business_pages SET published_publication_id=?,is_active=1 WHERE id=?")
      .run(branchPublicationId, branchPageId);
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-branch',?,'canonical','now')")
      .run(branchPageId);
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')")
      .run(pageId);

    const project = await buildOwnerPagesProject(env, {
      pageId,
      publicationId: "candidate-publication",
      snapshot: {
        business: { id: businessId, name: "Fixture", category: "services", status: "active" },
        page: { id: pageId, businessId, pageType: "main", template: "professional", has_menu: false, slug: "publication-main" },
        sections: [],
      },
      html: "<html><body>Candidate main</body></html>",
      mediaReferences: [],
    });

    expect(project?.artifacts.map((artifact) => artifact.path)).toContain("pages/publication-main");
    expect(project?.artifacts.map((artifact) => artifact.path)).not.toContain("pages/publication-branch");
    expect(project?.expectedRoutes.map((route) => route.path)).toContain("/b/publication-main");
    expect(project?.expectedRoutes.map((route) => route.path)).not.toContain("/b/publication-branch");
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(branchPageId))
      .toEqual({ published_publication_id: branchPublicationId });
  });

  it("keeps the active publication and persists a bounded route diagnostic on failed recovery verification", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const promotionResults: Parameters<typeof queuedPromotion>[0] = {
      prepare: { status: "prepared", promotionId: "promotion-route-mismatch", previewDeploymentId: "preview-route-mismatch", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "promotion-route-mismatch", previewDeploymentId: "preview-route-mismatch", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      production: { status: "in_progress", promotionId: "promotion-route-mismatch", deploymentId: "production-route-mismatch", verifiedRouteCount: 0 },
    };
    const provider = queuedPromotion(promotionResults);
    const env = ownerEnvironment(database);
    const publish = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-mismatch-recovery" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    const pending = await responseBody(publish);
    const activePublicationId = `pub_${String(pending.candidateId)}`;
    database.prepare("UPDATE business_pages SET draft_revision=9 WHERE id=?").run(pageId);
    promotionResults.production = {
      status: "failed",
      promotionId: "promotion-route-mismatch",
      deploymentId: "production-route-mismatch",
      verifiedRouteCount: 0,
      errorCode: "route_cache_control_mismatch",
      routeDiagnostic: { code: "route_cache_control_mismatch", routeIndex: 0, status: 200 },
    };

    const response = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);

    expect(response.status).toBe(202);
    expect(await responseBody(response)).toMatchObject({
      status: "in_progress",
      pendingReason: "production_route_mismatch",
      routeDiagnostic: { code: "route_cache_control_mismatch", routeIndex: 0, status: 200 },
    });
    expect(database.prepare("SELECT draft_revision,published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ draft_revision: 9, published_publication_id: activePublicationId });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id=?").get(pageId)?.count)).toBe(1);
    const receipt = database.prepare("SELECT result_json AS resultJson FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.create_publication_candidate'")
      .get(owner.subject) as { resultJson: string };
    expect(JSON.parse(receipt.resultJson)).toMatchObject({
      status: "production_pending",
      pendingReason: "production_route_mismatch",
      productionVerifiedRouteCount: 0,
      routeDiagnostic: { code: "route_cache_control_mismatch", routeIndex: 0, status: 200 },
    });
  });

  it("persists a safe orphan-reconciliation cause when production recovery cannot clean candidate objects", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const provider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "orphan-recovery", previewDeploymentId: "orphan-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "orphan-recovery", previewDeploymentId: "orphan-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      production: { status: "in_progress", promotionId: "orphan-recovery", deploymentId: "orphan-production", verifiedRouteCount: 0 },
    });
    const env = ownerEnvironment(database);
    const publish = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "orphan-recovery-receipt" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    const pending = await responseBody(publish);
    expect(pending.status).toBe("in_progress");

    const publicMedia = env.NEXTAP_PUBLIC_MEDIA as R2Bucket & { list(options: { prefix: string; cursor?: string }): Promise<unknown> };
    publicMedia.list = async () => { throw new Error("raw_storage_failure_detail"); };
    const recovery = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);

    expect(recovery.status).toBe(202);
    expect(await responseBody(recovery)).toMatchObject({ status: "in_progress" });
    const receipt = database.prepare("SELECT result_json AS resultJson FROM owner_operation_receipts WHERE operation_id=?")
      .get(String(pending.operationId)) as { resultJson: string };
    expect(JSON.parse(receipt.resultJson)).toMatchObject({ status: "production_pending", failureCode: "list_failed" });
    expect(receipt.resultJson).not.toContain("raw_storage_failure_detail");
  });

  it("persists only the bounded route diagnostic while production verification is pending", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const routeDiagnostic = { code: "route_not_yet_visible", routeIndex: 2, status: 404 } as const;
    const provider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "promotion-diagnostic", previewDeploymentId: "preview-diagnostic", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "promotion-diagnostic", previewDeploymentId: "preview-diagnostic", verifiedRouteCount: 1 },
      production: { status: "in_progress", promotionId: "promotion-diagnostic", deploymentId: "production-diagnostic", verifiedRouteCount: 2, routeDiagnostic },
    });
    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-diagnostic-publish" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(202);
    const body = await responseBody(response);
    expect(body, JSON.stringify({ body, productionCalls: provider.productionCalls })).toMatchObject({ status: "in_progress", routeDiagnostic });
    const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.create_publication_candidate'")
      .get(owner.subject) as { result_json: string };
    expect(JSON.parse(receipt.result_json)).toMatchObject({ status: "production_pending", routeDiagnostic });
    expect(receipt.result_json).not.toContain("/b/");

    const receiptResult = JSON.parse(receipt.result_json) as Record<string, unknown>;
    receiptResult.injected = { credential: "receipt-secret" };
    receiptResult.failureCode = "Untrusted diagnostic";
    receiptResult.failureStatus = 700;
    receiptResult.failurePhase = "preview";
    receiptResult.routeDiagnostic = { ...routeDiagnostic, url: "https://private.test/token-secret", body: "private body" };
    database.prepare("UPDATE owner_operation_receipts SET result_json=? WHERE actor_subject=? AND operation='owner.create_publication_candidate'")
      .run(JSON.stringify(receiptResult), owner.subject);
    database.prepare("UPDATE pages_target_lease SET operation_id='other-operation',lease_owner='other-owner',lease_expires_at='2999-01-01T00:00:00.000Z' WHERE target_id=1").run();
    const pendingStatus = await ownerRoute("GET", `/owner/operations/${String(body.operationId)}`, ownerEnvironment(database), owner, provider);
    const pendingBody = await responseBody(pendingStatus);
    expect(pendingBody).toMatchObject({ status: "in_progress", routeDiagnostic });
    expect(JSON.stringify(pendingBody)).not.toContain("private.test");
    expect(JSON.stringify(pendingBody)).not.toContain("token-secret");
    expect(JSON.stringify(pendingBody)).not.toContain("private body");
    const recoveredReceipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE operation_id=?")
      .get(String(body.operationId)) as { result_json: string };
    expect(JSON.parse(recoveredReceipt.result_json)).toMatchObject({
      candidateId: body.candidateId,
      operationId: body.operationId,
      status: "production_pending",
      routeDiagnostic,
    });
    expect(JSON.parse(recoveredReceipt.result_json)).not.toHaveProperty("injected");
    expect(JSON.parse(recoveredReceipt.result_json)).not.toHaveProperty("failureCode");
    expect(JSON.parse(recoveredReceipt.result_json)).not.toHaveProperty("failureStatus");
    expect(JSON.parse(recoveredReceipt.result_json)).not.toHaveProperty("failurePhase");
    expect(recoveredReceipt.result_json).not.toContain("private.test");
    expect(recoveredReceipt.result_json).not.toContain("token-secret");
    expect(recoveredReceipt.result_json).not.toContain("private body");

    receiptResult.routeDiagnostic = { ...routeDiagnostic, contentType: "text/html; secret=hostile-upstream-value" };
    database.prepare("UPDATE owner_operation_receipts SET result_json=? WHERE actor_subject=? AND operation='owner.create_publication_candidate'")
      .run(JSON.stringify(receiptResult), owner.subject);
    const hostileContentTypeStatus = await ownerRoute("GET", `/owner/operations/${String(body.operationId)}`, ownerEnvironment(database), owner, provider);
    expect(hostileContentTypeStatus.status).toBe(503);
    expect(JSON.stringify(await responseBody(hostileContentTypeStatus))).not.toContain("hostile-upstream-value");

    receiptResult.routeDiagnostic = { ...routeDiagnostic, routeIndex: 10_000 };
    database.prepare("UPDATE owner_operation_receipts SET result_json=? WHERE actor_subject=? AND operation='owner.create_publication_candidate'")
      .run(JSON.stringify(receiptResult), owner.subject);
    const invalidStatus = await ownerRoute("GET", `/owner/operations/${String(body.operationId)}`, ownerEnvironment(database), owner, provider);
    expect(invalidStatus.status).toBe(503);
    expect(await responseBody(invalidStatus)).toMatchObject({ error: "storage_unavailable" });
  });

  it("returns a bounded reason when production verification is pending without a route diagnostic", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const provider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "pending-without-diagnostic", previewDeploymentId: "pending-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "pending-without-diagnostic", previewDeploymentId: "pending-preview", verifiedRouteCount: 1 },
      production: { status: "in_progress", promotionId: "pending-without-diagnostic", deploymentId: "pending-production", verifiedRouteCount: 0 },
    });

    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-pending-without-diagnostic" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(202);
    expect(await responseBody(response)).toMatchObject({
      status: "in_progress",
      pendingReason: "production_verification_pending",
    });
    const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.create_publication_candidate'")
      .get(owner.subject) as { result_json: string };
    expect(JSON.parse(receipt.result_json)).toMatchObject({
      status: "production_pending",
      pendingReason: "production_verification_pending",
      productionVerifiedRouteCount: 0,
    });
  });

  it("persists safe provider diagnostics when active-publication recovery verification fails", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const promotionResults: Parameters<typeof queuedPromotion>[0] = {
      prepare: { status: "prepared", promotionId: "recovery-provider-failure", previewDeploymentId: "recovery-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "recovery-provider-failure", previewDeploymentId: "recovery-preview", verifiedRouteCount: 1 },
      production: { status: "in_progress", promotionId: "recovery-provider-failure", deploymentId: "recovery-production", verifiedRouteCount: 0 },
    };
    const provider = queuedPromotion(promotionResults);
    const env = ownerEnvironment(database);
    const publish = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "recovery-provider-failure" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    const pending = await responseBody(publish);
    const receiptBeforeRecovery = database.prepare("SELECT result_json AS resultJson FROM owner_operation_receipts WHERE operation_id=?")
      .get(String(pending.operationId)) as { resultJson: string };
    const hostileReceipt = JSON.parse(receiptBeforeRecovery.resultJson) as Record<string, unknown>;
    hostileReceipt.injected = { credential: "receipt-secret" };
    database.prepare("UPDATE owner_operation_receipts SET result_json=? WHERE operation_id=?")
      .run(JSON.stringify(hostileReceipt), String(pending.operationId));
    promotionResults.production = {
      status: "failed",
      promotionId: "recovery-provider-failure",
      deploymentId: "recovery-production",
      errorCode: "pages_deployment_lookup_failed",
      errorStatus: 502,
    };

    const response = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);

    expect(response.status).toBe(202);
    expect(await responseBody(response)).toMatchObject({
      status: "in_progress",
      pendingReason: "production_verification_unavailable",
    });
    const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE operation_id=?")
      .get(String(pending.operationId)) as { result_json: string };
    expect(JSON.parse(receipt.result_json)).toMatchObject({
      status: "production_pending",
      pendingReason: "production_verification_unavailable",
      candidateId: pending.candidateId,
      operationId: pending.operationId,
      failureCode: "pages_deployment_lookup_failed",
      failureStatus: 502,
      failurePhase: "production",
    });
    expect(JSON.parse(receipt.result_json)).not.toHaveProperty("injected");
    expect(receipt.result_json).not.toContain("receipt-secret");
    expect(receipt.result_json).not.toContain("response body");
    expect(receipt.result_json).not.toContain("secret-fixture");
  });

  it("persists only structured provider diagnostics after a recovery provider exception", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const results: Parameters<typeof queuedPromotion>[0] = {
      prepare: { status: "prepared", promotionId: "recovery-exception", previewDeploymentId: "recovery-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "recovery-exception", previewDeploymentId: "recovery-preview", verifiedRouteCount: 1 },
      production: { status: "in_progress", promotionId: "recovery-exception", deploymentId: "recovery-production", verifiedRouteCount: 0 },
    };
    const baseProvider = queuedPromotion(results);
    const provider = {
      ...baseProvider,
      async promoteProduction() {
        const error = new Error("provider response body contains secret-fixture") as Error & Record<string, unknown>;
        error.errorCode = "pages_deployment_lookup_failed";
        error.errorStatus = 502;
        error.body = "secret-fixture";
        error.untrusted = { credential: "receipt-secret" };
        throw error;
      },
    };
    const env = ownerEnvironment(database);
    const publish = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "recovery-provider-exception" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    const pending = await responseBody(publish);

    const response = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);

    expect(response.status).toBe(202);
    expect(await responseBody(response)).toMatchObject({
      status: "in_progress",
      pendingReason: "production_verification_unavailable",
    });
    const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE operation_id=?")
      .get(String(pending.operationId)) as { result_json: string };
    expect(JSON.parse(receipt.result_json)).toMatchObject({
      status: "production_pending",
      pendingReason: "production_verification_unavailable",
      failureCode: "pages_deployment_lookup_failed",
      failureStatus: 502,
      failurePhase: "production",
    });
    expect(receipt.result_json).not.toContain("secret-fixture");
    expect(receipt.result_json).not.toContain("receipt-secret");
    expect(JSON.parse(receipt.result_json)).not.toHaveProperty("body");
    expect(JSON.parse(receipt.result_json)).not.toHaveProperty("untrusted");
  });

  it.each([
    {
      label: "allowlisted provider error details",
      createError: () => {
        const error = new Error("pages_deployment_lookup_failed") as Error & Record<string, unknown>;
        error.providerStatus = 403;
        error.body = "provider response body contains secret-fixture";
        return error;
      },
      expectedDetails: { failureCode: "pages_deployment_lookup_failed", failureStatus: 403 },
    },
    {
      label: "hostile provider error details",
      createError: () => {
        const error = new Error("provider response body contains secret-fixture") as Error & Record<string, unknown>;
        error.providerStatus = 700;
        error.body = "secret-fixture";
        return error;
      },
      expectedDetails: {},
    },
    {
      label: "unknown exception",
      createError: () => new Error("secret-fixture"),
      expectedDetails: { failureCode: "promotion_unavailable", failurePhase: "production" },
    },
  ])("normalizes post-commit provider exceptions with $label", async ({ createError, expectedDetails }) => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const baseProvider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "post-commit-provider-error", previewDeploymentId: "post-commit-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "post-commit-provider-error", previewDeploymentId: "post-commit-preview", verifiedRouteCount: 1 },
      production: { status: "delivered", promotionId: "post-commit-provider-error", deploymentId: "post-commit-production", verifiedRouteCount: 1 },
    });
    const provider = {
      ...baseProvider,
      async promoteProduction() {
        throw createError();
      },
    };
    const env = ownerEnvironment(database);

    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "post-commit-provider-error" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(202);
    expect(await responseBody(response)).toMatchObject({
      status: "in_progress",
      pendingReason: "production_verification_unavailable",
    });
    const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE operation='owner.create_publication_candidate'")
      .get() as { result_json: string };
    const result = JSON.parse(receipt.result_json) as Record<string, unknown>;
    expect(result).toMatchObject({ status: "production_pending", pendingReason: "production_verification_unavailable", ...expectedDetails });
    expect(result).not.toHaveProperty("body");
    expect(receipt.result_json).not.toContain("secret-fixture");
    expect(database.prepare("SELECT state FROM pages_target_lease WHERE target_id=1").get()).toEqual({ state: "active" });
  });

  it("keeps the active publication and persists a busy Pages-target reason while another operation holds the lease", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    database.prepare(`INSERT INTO publication_candidates
      (id,business_id,page_id,business_revision,page_revision,snapshot_json,created_by_subject,created_at)
      VALUES ('active-candidate',?,?,0,0,'{}','owner-subject','now')`).run(businessId, pageId);
    database.prepare(`INSERT INTO page_publications
      (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
      VALUES ('pub_active-candidate',?,1,'{}','publications/page-owner-a/1.json','{}',?,'owner-subject','now','now')`)
      .run(pageId, "a".repeat(64));
    database.prepare("UPDATE business_pages SET published_publication_id='pub_active-candidate' WHERE id=?").run(pageId);
    database.prepare(`UPDATE pages_target_lease
      SET operation_id='another-operation',lease_owner='another-owner',lease_expires_at='2999-01-01T00:00:00.000Z',
        acquired_at='2026-01-01T00:00:00.000Z',state='active'
      WHERE target_id=1`).run();
    const provider = queuedPromotion({
      prepare: { status: "failed", promotionId: "unused" },
      previewStatus: { status: "failed", promotionId: "unused" },
      production: { status: "failed", promotionId: "unused" },
    });
    const env = ownerEnvironment(database);
    const publish = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "pages-target-busy" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    const pending = await responseBody(publish);
    const status = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);

    expect(publish.status).toBe(202);
    expect(status.status).toBe(202);
    expect(await responseBody(status)).toMatchObject({ status: "in_progress", pendingReason: "pages_target_busy" });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: "pub_active-candidate" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id=?").get(pageId)?.count)).toBe(1);
    const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.create_publication_candidate'")
      .get(owner.subject) as { result_json: string };
    expect(JSON.parse(receipt.result_json)).toMatchObject({ status: "candidate_ready", pendingReason: "pages_target_busy" });
  });

  it("persists and returns the allowlisted deployment-stage pending reason", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const provider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "stage-pending", previewDeploymentId: "stage-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "stage-pending", previewDeploymentId: "stage-preview", verifiedRouteCount: 1 },
      production: { status: "in_progress", promotionId: "stage-pending", deploymentId: "stage-production", pendingReason: "deployment_stage_pending" },
    });
    const env = ownerEnvironment(database);
    const post = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "stage-pending-publish" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(post.status).toBe(202);
    const pending = await responseBody(post);
    expect(pending).toMatchObject({ status: "in_progress", pendingReason: "deployment_stage_pending" });
    const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.create_publication_candidate'")
      .get(owner.subject) as { result_json: string };
    expect(JSON.parse(receipt.result_json)).toMatchObject({ status: "production_pending", pendingReason: "deployment_stage_pending" });

    const get = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);
    expect(get.status).toBe(202);
    expect(await responseBody(get)).toMatchObject({ status: "in_progress", pendingReason: "deployment_stage_pending" });
  });

  it("round-trips a production phase-claim race diagnostic in the pending receipt", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const provider: PagesPromotionProvider = {
      isProductionConfigured: () => true,
      async prepare() {
        const receipt = database.prepare("SELECT operation_id AS operationId FROM owner_operation_receipts WHERE actor_subject=?")
          .get(owner.subject) as { operationId: string };
        const lease = database.prepare("SELECT generation FROM pages_target_lease WHERE target_id=1").get() as { generation: number };
        database.prepare(`INSERT INTO pages_target_phase_claims
          (target_id,fencing_generation,operation_id,phase,attempt_token,attempt_expires_at,updated_at)
          VALUES (1,?,?, 'production','expired-production-attempt','2020-01-01T00:00:00.000Z','2020-01-01T00:00:00.000Z')`)
          .run(lease.generation, receipt.operationId);
        return { status: "prepared", promotionId: "phase-claim-race", previewDeploymentId: "phase-claim-preview", verifiedRouteCount: 1 };
      },
      async promoteProduction() { throw new Error("production provider must not run after claim race"); },
      async getStatus() { throw new Error("unexpected_status_call"); },
    };
    const env = ownerEnvironment(database, { phaseClaimReplacementChanges: 0 });
    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "production-phase-claim-race" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(202);
    expect(await responseBody(response)).toMatchObject({ status: "in_progress" });
    const receipt = database.prepare("SELECT result_json AS resultJson FROM owner_operation_receipts WHERE actor_subject=?")
      .get(owner.subject) as { resultJson: string };
    expect(JSON.parse(receipt.resultJson)).toMatchObject({
      status: "production_pending", failureCode: "claim_update_raced", failurePhase: "production",
    });
    expect(receipt.resultJson).not.toContain("synthetic");
  });

  it("renews the exact phase claim throughout preview and production provider work", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const renewals: string[] = [];
    const providerRenewers: (() => Promise<boolean>)[] = [];
    const provider: PagesPromotionProvider = {
      isProductionConfigured: () => true,
      async prepare(input) {
        expect(input.renewLease).toBeTypeOf("function");
        providerRenewers.push(input.renewLease!);
        expect(await input.renewLease?.()).toBe(true);
        renewals.push("preview-prepare");
        return { status: "in_progress", promotionId: "renewal-promotion", previewDeploymentId: "renewal-preview" };
      },
      async promoteProduction(input) {
        expect(input.renewLease).toBeTypeOf("function");
        providerRenewers.push(input.renewLease!);
        expect(await input.renewLease?.()).toBe(true);
        renewals.push("production-promote");
        return { status: "in_progress", promotionId: "renewal-promotion", deploymentId: "renewal-production" };
      },
      async getStatus(input) {
        expect(input.renewLease).toBeTypeOf("function");
        providerRenewers.push(input.renewLease!);
        expect(await input.renewLease?.()).toBe(true);
        renewals.push(`${input.phase}-status`);
        return input.phase === "preview"
          ? { status: "prepared", promotionId: "renewal-promotion", previewDeploymentId: "renewal-preview", verifiedRouteCount: 1 }
          : { status: "delivered", promotionId: "renewal-promotion", deploymentId: "renewal-production" };
      },
    };
    const env = ownerEnvironment(database);
    const publish = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-renewal" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    expect(publish.status).toBe(202);
    const pending = await responseBody(publish);

    const preview = await ownerRoute("GET", `/owner/operations/${String(pending.operationId)}`, env, owner, provider);
    expect(preview.status).toBe(202);
    const productionPending = await responseBody(preview);
    const delivered = await ownerRoute("GET", `/owner/operations/${String(productionPending.operationId)}`, env, owner, provider);

    expect(delivered.status).toBe(200);
    expect(await responseBody(delivered)).toMatchObject({ status: "delivered" });
    expect(renewals).toEqual(["preview-prepare", "preview-status", "production-promote", "production-status"]);
    expect(await Promise.all(providerRenewers.map((renew) => renew()))).toEqual([false, false, false, false]);
    expect(database.prepare("SELECT state,last_terminal_status FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "idle", last_terminal_status: "delivered" });
  });

  it("stops provider progression when lease renewal fails and leaves the receipt pending", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    let providerCalls = 0;
    const provider: PagesPromotionProvider = {
      isProductionConfigured: () => true,
      async prepare(input) {
        providerCalls += 1;
        database.prepare("UPDATE pages_target_lease SET lease_expires_at='1970-01-01T00:00:00.000Z' WHERE target_id=1").run();
        expect(await input.renewLease?.()).toBe(false);
        return { status: "failed", promotionId: "expired-promotion" };
      },
      async promoteProduction() { providerCalls += 1; return { status: "delivered", promotionId: "unexpected" }; },
      async getStatus() { providerCalls += 1; return { status: "delivered", promotionId: "unexpected" }; },
    };
    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-renewal-failure" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(202);
    const pending = await responseBody(response);
    const receipt = database.prepare("SELECT result_json AS resultJson FROM owner_operation_receipts WHERE operation_id=?")
      .get(String(pending.operationId)) as { resultJson: string };
    expect(JSON.parse(receipt.resultJson)).toMatchObject({ status: "candidate_ready" });
    expect(JSON.parse(receipt.resultJson)).not.toHaveProperty("promotionId");
    expect(providerCalls).toBe(1);
  });

  it("does not write a provider receipt after the phase attempt becomes stale", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    let providerCalls = 0;
    const provider: PagesPromotionProvider = {
      isProductionConfigured: () => true,
      async prepare(input) {
        providerCalls += 1;
        const claim = database.prepare("SELECT attempt_token AS attemptToken FROM pages_target_phase_claims WHERE target_id=1 AND phase='preview'")
          .get() as { attemptToken: string };
        database.prepare("UPDATE pages_target_phase_claims SET attempt_token=? WHERE target_id=1 AND phase='preview'")
          .run(`${claim.attemptToken}-replaced`);
        expect(await input.renewLease?.()).toBe(false);
        return { status: "prepared", promotionId: "stale-promotion", previewDeploymentId: "stale-preview", verifiedRouteCount: 1 };
      },
      async promoteProduction() { providerCalls += 1; return { status: "delivered", promotionId: "unexpected" }; },
      async getStatus() { providerCalls += 1; return { status: "delivered", promotionId: "unexpected" }; },
    };
    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-stale-attempt" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(202);
    const pending = await responseBody(response);
    const receipt = database.prepare("SELECT result_json AS resultJson FROM owner_operation_receipts WHERE operation_id=?")
      .get(String(pending.operationId)) as { resultJson: string };
    expect(JSON.parse(receipt.resultJson)).toMatchObject({ status: "candidate_ready" });
    expect(JSON.parse(receipt.resultJson)).not.toHaveProperty("promotionId");
    expect(providerCalls).toBe(1);
  });

  it("returns in progress to a duplicate GET while the same operation owns preview preparation", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    let notifyPrepareStarted: (() => void) | undefined;
    let finishPrepare: ((result: PagesPromotionResult) => void) | undefined;
    const prepareStarted = new Promise<void>((resolve) => { notifyPrepareStarted = resolve; });
    const pendingPrepare = new Promise<PagesPromotionResult>((resolve) => { finishPrepare = resolve; });
    let prepareCalls = 0;
    const provider: PagesPromotionProvider = {
      isProductionConfigured: () => true,
      async prepare() {
        prepareCalls += 1;
        notifyPrepareStarted?.();
        return pendingPrepare;
      },
      async promoteProduction() { return { status: "failed", promotionId: "unexpected" }; },
      async getStatus() { return { status: "failed", promotionId: "unexpected" }; },
    };
    const env = ownerEnvironment(database);
    const firstRequest = ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "duplicate-operation-publish" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    await prepareStarted;
    const operation = database.prepare("SELECT operation_id AS operationId FROM owner_operation_receipts WHERE actor_subject=?")
      .get(owner.subject) as { operationId: string };

    const duplicate = await ownerRoute("GET", `/owner/operations/${operation.operationId}`, env, owner, provider);
    expect(duplicate.status).toBe(202);
    expect(await responseBody(duplicate)).toMatchObject({ status: "in_progress", operationId: operation.operationId });
    expect(prepareCalls).toBe(1);

    finishPrepare?.({ status: "in_progress", promotionId: "duplicate-promotion" });
    const firstResponse = await firstRequest;
    expect(firstResponse.status).toBe(202);
    expect(await responseBody(firstResponse)).toMatchObject({ status: "in_progress", operationId: operation.operationId });
    expect(prepareCalls).toBe(1);
  });

  it("serializes Pages publication across businesses and resumes the owning operation with its fencing generation", async () => {
    const database = seededDatabase();
    const secondBusinessId = "publication-business-2";
    const secondPageId = "publication-page-2";
    addOwnerBusinessPage(database, secondBusinessId, secondPageId, "publication-secondary");
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);

    const calls: { operationId: string; pageId: string; fencingGeneration: number; action: string }[] = [];
    let firstPagePrepareCalls = 0;
    const assertLease = (input: { operationId: string; fencingGeneration: number }) => {
      const current = database.prepare(`SELECT 1 AS valid FROM pages_target_lease
        WHERE target_id=1 AND state='active' AND operation_id=? AND lease_owner=?
          AND generation=? AND julianday(lease_expires_at)>julianday(?)`)
        .get(input.operationId, owner.subject, input.fencingGeneration, new Date().toISOString());
      expect(current).toEqual({ valid: 1 });
    };
    const provider: PagesPromotionProvider = {
      isProductionConfigured: () => true,
      async prepare(input) {
        assertLease(input);
        calls.push({ operationId: input.operationId, pageId: input.pageId, fencingGeneration: input.fencingGeneration, action: "prepare" });
        if (input.pageId === pageId && firstPagePrepareCalls++ < 2) {
          return { status: "in_progress", promotionId: "first-promotion" };
        }
        return { status: "prepared", promotionId: `${input.pageId}-promotion`, previewDeploymentId: `${input.pageId}-preview`, previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 };
      },
      async promoteProduction(input) {
        assertLease(input);
        calls.push({ operationId: input.operationId, pageId: input.pageId, fencingGeneration: input.fencingGeneration, action: "promote" });
        return { status: "delivered", promotionId: `${input.pageId}-promotion`, deploymentId: `${input.pageId}-production` };
      },
      async getStatus(input) {
        assertLease(input);
        calls.push({ operationId: input.operationId, pageId: pageId, fencingGeneration: input.fencingGeneration, action: `status-${input.phase}` });
        return { status: "failed", promotionId: input.promotionId, errorCode: "unexpected_status_poll" };
      },
    };
    const env = ownerEnvironment(database);

    const firstResponse = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "cross-business-publish-1" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    expect(firstResponse.status).toBe(202);
    const first = await responseBody(firstResponse);
    expect(database.prepare("SELECT state,generation,operation_id FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "active", generation: 1, operation_id: first.operationId });

    const secondResponse = await ownerRoute("POST", `/owner/pages/${secondPageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "cross-business-publish-2" },
      body: JSON.stringify({ businessId: secondBusinessId, expectedRevisions: revisions }),
    });
    expect(secondResponse.status).toBe(202);
    const second = await responseBody(secondResponse);
    expect(second.operationId).not.toBe(first.operationId);
    expect(calls.map(({ pageId: calledPageId }) => calledPageId)).toEqual([pageId]);

    database.prepare("UPDATE pages_target_lease SET lease_expires_at='1970-01-01T00:00:00.000Z' WHERE target_id=1").run();
    const resumed = await ownerRoute("GET", `/owner/operations/${String(first.operationId)}`, env, owner, provider);
    expect(resumed.status).toBe(202);
    expect(await responseBody(resumed)).toMatchObject({ status: "in_progress", operationId: first.operationId });
    expect(database.prepare("SELECT state,generation,operation_id FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "active", generation: 1, operation_id: first.operationId });
    expect(calls.at(-1)).toMatchObject({ operationId: first.operationId, pageId, fencingGeneration: 1, action: "prepare" });

    const blocked = await ownerRoute("GET", `/owner/operations/${String(second.operationId)}`, env, owner, provider);
    expect(blocked.status).toBe(202);
    expect(await responseBody(blocked)).toMatchObject({ status: "in_progress", operationId: second.operationId });
    expect(calls.at(-1)).toMatchObject({ operationId: first.operationId, fencingGeneration: 1 });

    const delivered = await ownerRoute("GET", `/owner/operations/${String(first.operationId)}`, env, owner, provider);
    expect(delivered.status).toBe(200);
    expect(await responseBody(delivered)).toMatchObject({ status: "delivered" });
    expect(database.prepare("SELECT state,generation,operation_id,last_terminal_status FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "idle", generation: 1, operation_id: null, last_terminal_status: "delivered" });

    const secondDelivered = await ownerRoute("GET", `/owner/operations/${String(second.operationId)}`, env, owner, provider);
    expect(secondDelivered.status).toBe(200);
    expect(await responseBody(secondDelivered)).toMatchObject({ status: "delivered" });
    expect(calls.filter(({ pageId: calledPageId }) => calledPageId === secondPageId))
      .toEqual(expect.arrayContaining([expect.objectContaining({ operationId: second.operationId, fencingGeneration: 2, action: "prepare" })]));
    expect(database.prepare("SELECT state,generation,operation_id,last_terminal_status FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "idle", generation: 2, operation_id: null, last_terminal_status: "delivered" });
  });

  it("requires a Pages promotion provider before creating a candidate", async () => {
    const database = seededDatabase();
    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, undefined, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-no-provider" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(503);
    expect(await responseBody(response)).toEqual({ error: "promotion_unavailable", recoverable: true });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.publication_candidate_created'").get()?.count)).toBe(0);
  });

  it("requires production Pages readiness before candidate activation", async () => {
    const database = seededDatabase();
    const provider = queuedPromotion({
      prepare: { status: "failed", promotionId: "unused", errorCode: "unused" },
      previewStatus: { status: "failed", promotionId: "unused", errorCode: "unused" },
      production: { status: "failed", promotionId: "unused", errorCode: "unused" },
      productionConfigured: false,
    });
    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-not-ready" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(503);
    expect(await responseBody(response)).toEqual({ error: "promotion_unavailable", recoverable: true });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: null });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(0);
  });

  it("records a redacted Pages provider code and status when preview fails", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const provider = queuedPromotion({
      prepare: { status: "failed", promotionId: "preview-rejected", errorCode: "pages_upload_token_failed", errorStatus: 403 },
      previewStatus: { status: "failed", promotionId: "preview-rejected" },
      production: { status: "failed", promotionId: "unused" },
    });

    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-provider-error" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(503);
    expect(await responseBody(response)).toMatchObject({ providerError: { code: "pages_upload_token_failed", status: 403 } });
    const receipt = database.prepare("SELECT result_json FROM owner_operation_receipts WHERE operation='owner.create_publication_candidate'").get() as { result_json: string };
    expect(JSON.parse(receipt.result_json)).toMatchObject({ status: "failed", failureCode: "pages_upload_token_failed", failureStatus: 403 });
  });

  it("allows a fresh publish attempt after a terminal Pages deployment lookup failure", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const failedProvider = queuedPromotion({
      prepare: { status: "failed", promotionId: "lookup-failed", errorCode: "pages_deployment_lookup_incomplete" },
      previewStatus: { status: "failed", promotionId: "lookup-failed" },
      production: { status: "failed", promotionId: "unused" },
    });
    const firstAttempt = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, failedProvider, {
      headers: { "content-type": "application/json", "idempotency-key": "publish-lookup-failed" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    expect(firstAttempt.status).toBe(503);
    const failed = database.prepare(`SELECT entity_id AS candidateId,result_json AS resultJson
      FROM owner_operation_receipts WHERE actor_subject=? AND idempotency_key='publish-lookup-failed'`).get(owner.subject) as { candidateId: string; resultJson: string };
    expect(JSON.parse(failed.resultJson)).toMatchObject({ status: "failed", failureCode: "pages_deployment_lookup_incomplete" });
    expect(database.prepare("SELECT status FROM publication_candidates WHERE id=?").get(failed.candidateId))
      .toEqual({ status: "pending_artifacts" });

    const sameKeyReplay = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, failedProvider, {
      headers: { "content-type": "application/json", "idempotency-key": "publish-lookup-failed" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    expect(sameKeyReplay.status).toBe(503);
    expect(failedProvider.prepareCalls).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates WHERE page_id=?").get(pageId)?.count)).toBe(1);

    const retryProvider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "retry-promotion", previewDeploymentId: "retry-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "retry-promotion", previewDeploymentId: "retry-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      production: { status: "delivered", promotionId: "retry-promotion", deploymentId: "retry-production", verifiedRouteCount: 1 },
    });
    const retried = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, retryProvider, {
      headers: { "content-type": "application/json", "idempotency-key": "publish-lookup-retry" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(retried.status).toBe(200);
    const delivered = await responseBody(retried);
    expect(delivered).toMatchObject({ status: "delivered" });
    expect(delivered.candidateId).not.toBe(failed.candidateId);
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: delivered.publicationId });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id=?").get(pageId)?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates WHERE page_id=?").get(pageId)?.count)).toBe(2);
    expect(database.prepare("SELECT state,generation,last_terminal_status FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "idle", generation: 2, last_terminal_status: "delivered" });
  });

  it("rejects activation if the owner draft revision changes after preview preparation", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    let batchCount = 0;
    const env = ownerEnvironment(database, {
      beforeBatch: () => {
        batchCount += 1;
        if (batchCount === 2) {
          database.prepare("UPDATE owner_page_drafts SET revision=1 WHERE page_id=?").run(pageId);
        }
      },
    });
    const provider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "promotion-stale", previewDeploymentId: "preview-stale", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "promotion-stale", previewDeploymentId: "preview-stale", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      production: { status: "delivered", promotionId: "promotion-stale", deploymentId: "production-stale" },
    });

    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, env, owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "route-publish-stale-activation" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(409);
    expect(await responseBody(response)).toMatchObject({ error: "revision_conflict", recoverable: true });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: null });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_publications").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(1);
    expect(provider.productionCalls).toBe(0);
    expect(database.prepare("SELECT state,generation,operation_id,last_terminal_status FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "idle", generation: 1, operation_id: null, last_terminal_status: "failed" });
  });

  it("restores the previous active publication when production Pages delivery fails", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    const firstProvider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "first-promotion", previewDeploymentId: "first-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "first-promotion", previewDeploymentId: "first-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      production: { status: "delivered", promotionId: "first-promotion", deploymentId: "first-production" },
    });
    const firstResponse = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, firstProvider, {
      headers: { "content-type": "application/json", "idempotency-key": "publish-first-version" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    expect(firstResponse.status).toBe(200);
    const first = await responseBody(firstResponse);
    const oldPublicationId = String(first.publicationId);

    database.prepare("UPDATE business_pages SET draft_revision=1 WHERE id=?").run(pageId);
    database.prepare("UPDATE owner_page_drafts SET revision=1,content_json=? WHERE page_id=?")
      .run(JSON.stringify({ sections: [{ sectionId: "section-contact", content: { phone: "+15550000009" } }] }), pageId);
    const failingProvider = queuedPromotion({
      prepare: { status: "prepared", promotionId: "replacement-promotion", previewDeploymentId: "replacement-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      previewStatus: { status: "prepared", promotionId: "replacement-promotion", previewDeploymentId: "replacement-preview", previewOrigin: "https://preview.example.test", verifiedRouteCount: 1 },
      production: { status: "failed", promotionId: "replacement-promotion", deploymentId: "replacement-production", errorCode: "production_origin_unavailable" },
    });
    const replacement = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, failingProvider, {
      headers: { "content-type": "application/json", "idempotency-key": "publish-failed-replacement" },
      body: JSON.stringify({ businessId, expectedRevisions: { draft: 1, page: 1, grant: 0, assignment: 0 } }),
    });

    expect(replacement.status).toBe(503);
    expect(await responseBody(replacement)).toMatchObject({ error: "publication_failed", recoverable: true });
    expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ published_publication_id: oldPublicationId });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id=?").get(pageId)?.count)).toBe(2);
    expect(database.prepare("SELECT id FROM page_publications WHERE page_id=? AND id=?").get(pageId, oldPublicationId))
      .toEqual({ id: oldPublicationId });
    expect(database.prepare("SELECT state,generation,operation_id,last_terminal_status FROM pages_target_lease WHERE target_id=1").get())
      .toEqual({ state: "idle", generation: 2, operation_id: null, last_terminal_status: "failed" });
  });

  it("keeps compensation pending and stops provider work when its lease callback fails", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('publication-main',?,'canonical','now')").run(pageId);
    let prepareCalls = 0;
    let productionCalls = 0;
    const provider: PagesPromotionProvider = {
      isProductionConfigured: () => true,
      async prepare(input) {
        prepareCalls += 1;
        if (prepareCalls === 1) {
          return { status: "prepared", promotionId: "compensation-failure", previewDeploymentId: "candidate-preview", verifiedRouteCount: 1 };
        }
        expect(input.renewLease).toBeTypeOf("function");
        database.prepare("UPDATE pages_target_lease SET lease_expires_at='1970-01-01T00:00:00.000Z' WHERE target_id=1").run();
        expect(await input.renewLease?.()).toBe(false);
        return { status: "prepared", promotionId: "restore-promotion", previewDeploymentId: "restore-preview", verifiedRouteCount: 1 };
      },
      async promoteProduction() {
        productionCalls += 1;
        return productionCalls === 1
          ? { status: "failed", promotionId: "compensation-failure", deploymentId: "candidate-production", errorCode: "origin_failed" }
          : { status: "delivered", promotionId: "restore-promotion", deploymentId: "restore-production", verifiedRouteCount: 1 };
      },
      async getStatus() { throw new Error("unexpected_status_call"); },
    };

    const response = await ownerRoute("POST", `/owner/pages/${pageId}/publish`, ownerEnvironment(database), owner, provider, {
      headers: { "content-type": "application/json", "idempotency-key": "publish-compensation-renew-failure" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });

    expect(response.status).toBe(202);
    expect(await responseBody(response)).toMatchObject({ status: "in_progress" });
    expect(prepareCalls).toBe(2);
    expect(productionCalls).toBe(1);
    expect(database.prepare("SELECT state,operation_id FROM pages_target_lease WHERE target_id=1").get())
      .toMatchObject({ state: "active", operation_id: expect.any(String) });
    const receipt = database.prepare("SELECT result_json AS resultJson FROM owner_operation_receipts WHERE actor_subject=?")
      .get(owner.subject) as { resultJson: string };
    expect(JSON.parse(receipt.resultJson)).toMatchObject({ status: "compensation_pending" });
  });
});

function createCandidate(db: D1Database, options: {
  identity?: typeof owner | typeof staff;
  idempotencyKey?: string;
  expectedRevisions?: typeof revisions;
} = {}) {
  return createOwnerPublicationCandidate({
    db,
    identity: options.identity ?? owner,
    businessId,
    pageId,
    expectedRevisions: options.expectedRevisions ?? revisions,
    idempotencyKey: options.idempotencyKey ?? "publish-key-1",
    operationId: () => "publish-operation-1",
    now: () => "2026-11-19T12:00:00.000Z",
  });
}

function seededDatabase(options: { staff?: boolean } = {}): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  databases.push(database);
  const migrations = [
    "0001_phase1_core_schema.sql", "0002_permanent_slug_aliases.sql", "0003_approved_page_publication_contracts.sql",
    "0004_admin_staff_capabilities.sql", "0005_phase2_profile_feature_sections.sql", "0006_card_batch_codes.sql",
    "0007_publication_candidates.sql", "0008_phase4_5_owner_service.sql",
    "0009_replacement_media_deletions.sql", "0010_pages_target_lease_backup_prune_outbox.sql",
    "0011_pages_target_phase_claims.sql", "0012_compensation_phase_claims.sql",
    "0013_schedule_work_claims.sql", "0014_page_schedule_generations.sql",
    "0015_catalog_product_images.sql", "0016_catalog_payload_staging.sql",
    "0017_catalog_private_payload_staging.sql", "0018_media_page_scope.sql", "0019_profile_palette.sql",
  ];
  for (const migration of migrations) database.exec(readFileSync(`infra/cloudflare/d1/migrations/${migration}`, "utf8"));
  database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES (?, 'Fixture','services','active','now','now')").run(businessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES (?,?,'main','professional','now','now')").run(pageId, businessId);
  database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('owner-identity',?,?, 'owner@example.test','owner@example.test','now','now')")
    .run(owner.issuer, owner.subject);
  database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('owner-membership',?,'owner-identity','owner','now','now')").run(businessId);
  database.prepare("INSERT INTO owner_service_settings (business_id,enabled,updated_by_subject,updated_at) VALUES (?,1,'admin','now')").run(businessId);
  database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,'owner-subject','now')").run(pageId, businessId);
  database.prepare("INSERT INTO page_assignment_revisions (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,'admin','now')").run(pageId, businessId);
  database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES (?,?, 'profile',1,'admin','now')").run(businessId, pageId);
  database.prepare("INSERT INTO page_sections (id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at) VALUES ('section-contact',?,'contact','Contact',0,1,'contact','{\"phone\":\"+15550000001\",\"email\":\"hello@example.test\"}','now','now')").run(pageId);
  if (options.staff) {
    database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('staff-identity',?,?, 'staff@example.test','staff@example.test','now','now')")
      .run(staff.issuer, staff.subject);
    database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('staff-membership',?,'staff-identity','staff','now','now')").run(businessId);
  }
  return database;
}

function addOwnerBusinessPage(database: DatabaseSync, otherBusinessId: string, otherPageId: string, slug: string): void {
  database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES (?, 'Second fixture','services','active','now','now')")
    .run(otherBusinessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES (?,?, 'main','professional','now','now')")
    .run(otherPageId, otherBusinessId);
  database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES (?,?, 'owner-identity','owner','now','now')")
    .run(`${otherBusinessId}-owner-membership`, otherBusinessId);
  database.prepare("INSERT INTO owner_service_settings (business_id,enabled,updated_by_subject,updated_at) VALUES (?,1,'admin','now')")
    .run(otherBusinessId);
  database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?, 'owner-subject','now')")
    .run(otherPageId, otherBusinessId);
  database.prepare("INSERT INTO page_assignment_revisions (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?, 'admin','now')")
    .run(otherPageId, otherBusinessId);
  database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES (?,?, 'profile',1,'admin','now')")
    .run(otherBusinessId, otherPageId);
  database.prepare("INSERT INTO page_sections (id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at) VALUES (?,?,'contact','Contact',0,1,'contact','{}','now','now')")
    .run(`${otherPageId}-contact`, otherPageId);
  database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES (?,?,'canonical','now')").run(slug, otherPageId);
}

function ownerEnvironment(database: DatabaseSync, d1Options: { beforeBatch?: () => void; phaseClaimReplacementChanges?: number } = {}): Env {
  const media = memoryBucket();
  return {
    APP_ENV: "development",
    ACCESS_TEAM_DOMAIN: "access.example",
    ACCESS_AUD: "staff-audience",
    OWNER_ACCESS_AUD: "owner-audience",
    NEXTAP_DB: sqliteD1(database, d1Options),
    NEXTAP_PRIVATE_MEDIA: media,
    NEXTAP_PUBLIC_MEDIA: media,
    NEXTAP_PUBLIC_MEDIA_BASE_URL: "https://media.example.test",
  } as unknown as Env;
}

function ownerRoute(
  method: string,
  path: string,
  env: Env,
  identity: typeof owner,
  provider?: PagesPromotionProvider,
  init: RequestInit = {},
): Promise<Response> {
  return handleOwnerRoute(new Request(`https://owner.example.test${path}`, { ...init, method }), env as never, async () => identity, provider)
    .then((response) => {
      if (!response) throw new Error(`Owner route did not handle ${path}`);
      return response;
    });
}

async function responseBody(response: Response): Promise<Record<string, unknown>> {
  return await response.json() as Record<string, unknown>;
}

function createPublicationProviderFetch(): typeof fetch {
  const assets = new Map<string, { bytes: Uint8Array; contentType: string }>();
  const deployments = new Map<string, { environment: "preview" | "production"; manifest: Record<string, string> }>();
  let deploymentNumber = 0;
  return async (input, init) => {
    const url = String(input);
    if (url.endsWith("/projects/project-test")) return Response.json({ success: true, result: { production_branch: "main" } });
    if (url.endsWith("/upload-token")) return Response.json({ success: true, result: { jwt: "upload-token-fixture" } });
    if (url.endsWith("/pages/assets/check-missing")) {
      const payload = JSON.parse(String(init?.body)) as { hashes: string[] };
      return Response.json({ success: true, result: payload.hashes });
    }
    if (url.endsWith("/pages/assets/upload")) {
      const payload = JSON.parse(String(init?.body)) as { key: string; value: string; metadata: { contentType: string } }[];
      for (const asset of payload) assets.set(asset.key, { bytes: new Uint8Array(Buffer.from(asset.value, "base64")), contentType: asset.metadata.contentType });
      return Response.json({ success: true, result: {} });
    }
    if (url.endsWith("/pages/assets/upsert-hashes")) return Response.json({ success: true, result: {} });
    if (url.includes("/deployments?") && init?.method !== "POST") {
      return Response.json({ success: true, result: [], result_info: { page: 1, per_page: 20, total_pages: 1 } });
    }
    if (url.endsWith("/deployments") && init?.method === "POST") {
      const form = init.body as FormData;
      const id = `deployment-${++deploymentNumber}`;
      const environment = form.has("branch") ? "preview" : "production";
      deployments.set(id, { environment, manifest: JSON.parse(String(form.get("manifest"))) as Record<string, string> });
      return Response.json({ success: true, result: { id, url: `https://${id}.pages.dev`, environment } });
    }
    const deployment = [...deployments.entries()].find(([id]) => url.endsWith(`/deployments/${id}`));
    if (deployment) return Response.json({ success: true, result: { environment: deployment[1].environment, latest_stage: { status: "success" } } });
    const route = [...deployments.values()].find((_item) => url.startsWith("https://production.pages.test")
      || [...deployments.entries()].some(([id]) => url.startsWith(`https://${id}.pages.dev`)));
    if (route) {
      const pathname = new URL(url).pathname;
      const artifactPath = pathname.startsWith("/b/") ? `/pages/${pathname.slice(3)}` : pathname;
      const hash = route.manifest[artifactPath];
      const artifact = hash ? assets.get(hash) : undefined;
      if (artifact) {
        const body = new ArrayBuffer(artifact.bytes.byteLength);
        new Uint8Array(body).set(artifact.bytes);
        return new Response(body, { headers: {
          "content-type": artifact.contentType,
          "cache-control": "public, max-age=0, must-revalidate",
        } });
      }
    }
    throw new Error(`unexpected_publication_provider_request:${url}`);
  };
}

function queuedPromotion(results: {
  prepare: PagesPromotionResult;
  previewStatus: PagesPromotionResult;
  production: PagesPromotionResult;
  productionConfigured?: boolean;
}): PagesPromotionProvider & { prepareCalls: number; statusCalls: number; productionCalls: number } {
  let prepareCalls = 0;
  let statusCalls = 0;
  let productionCalls = 0;
  return {
    isProductionConfigured: () => results.productionConfigured ?? true,
    get prepareCalls() { return prepareCalls; },
    get statusCalls() { return statusCalls; },
    get productionCalls() { return productionCalls; },
    async prepare() { prepareCalls += 1; return results.prepare; },
    async promoteProduction() { productionCalls += 1; return results.production; },
    async getStatus({ phase }) { statusCalls += 1; return phase === "preview" ? results.previewStatus : results.production; },
  };
}

function memoryBucket(): R2Bucket {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  return {
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(object.bytes.slice()); controller.close(); } });
      return { key, size: object.bytes.byteLength, etag: "etag", httpEtag: "etag", httpMetadata: { contentType: object.contentType }, body, writeHttpMetadata() {} };
    },
    async put(key, value, options) {
      const bytes = typeof value === "string" ? new TextEncoder().encode(value)
        : value instanceof Uint8Array ? value.slice()
          : new Uint8Array(await new Response(value as BodyInit).arrayBuffer());
      const contentType = options?.httpMetadata?.contentType ?? "application/octet-stream";
      objects.set(key, { bytes, contentType });
      return { key, size: bytes.byteLength, etag: "etag" };
    },
    async head(key) {
      const object = objects.get(key);
      return object ? { key, size: object.bytes.byteLength, etag: "etag", httpMetadata: { contentType: object.contentType } } : null;
    },
    async delete(keys) {
      for (const key of typeof keys === "string" ? [keys] : keys) objects.delete(key);
    },
    async list({ prefix }) {
      const listed = [...objects.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, object]) => ({
        key, size: object.bytes.byteLength, etag: "etag", uploaded: new Date(0), httpMetadata: { contentType: object.contentType },
      }));
      return { objects: listed, truncated: false, delimitedPrefixes: [] };
    },
  };
}

async function seedRollbackPublications(database: DatabaseSync, env: Env): Promise<void> {
  const managedPage = { pageId, slug: "managed-old", html: "<!doctype html><p>old retained page</p>" };
  const currentPage = { pageId, slug: "managed-current", html: "<!doctype html><html><body>current page</body></html>" };
  database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('managed-current',?,'canonical','now')").run(pageId);
  for (const route of [managedPage, currentPage]) {
    const version = route.slug === "managed-old" ? 1 : 2;
    const publicationId = route.slug === "managed-old" ? "old-publication" : route.slug === "managed-current" ? "current-publication" : "other-publication";
    const candidateId = `candidate-${publicationId}`;
    const htmlKey = `public/publications/${candidateId}/${publicationId}/index.html`;
    const html = new TextEncoder().encode(route.html);
    await env.NEXTAP_PUBLIC_MEDIA.put(htmlKey, html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
    const manifest = await buildPublicationManifest({ identity: { candidateId, publicationId, publicationVersion: version }, htmlKey, htmlBytes: html, media: [] });
    const serialized = await hashSerializedManifest(manifest);
    const snapshotJson = JSON.stringify({
      page: { id: route.pageId, businessId, hasMenu: false, slug: route.slug },
      business: { id: businessId, name: "Fixture", category: "services", status: "active" },
      sections: [],
    });
    database.prepare(`INSERT INTO page_publications
      (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
      VALUES (?,?,?,?,?,?,?,'staff-subject','now','now')`)
      .run(publicationId, route.pageId, version, snapshotJson, htmlKey, serialized.manifestJson, serialized.manifestSha256);
    if (route.slug !== "managed-old") database.prepare("UPDATE business_pages SET published_publication_id=?,is_active=1 WHERE id=?").run(publicationId, route.pageId);
  }
  database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('managed-old',?,'alias','now')").run(pageId);
  database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('managed-old-alias',?,'alias','now')").run(pageId);
}

function rollbackProvider(options: { prepareResult?: PagesPromotionResult } = {}) {
  const previewInputs: Parameters<PagesPromotionProvider["prepare"]>[0][] = [];
  let productionCalls = 0;
  let delivered = false;
  const provider: PagesPromotionProvider = {
    isProductionConfigured: () => true,
    async prepare(input) {
      previewInputs.push(input);
      return options.prepareResult ?? { status: "prepared", promotionId: "rollback-pages-operation", previewDeploymentId: "rollback-preview", verifiedRouteCount: input.expectedRoutes.length };
    },
    async promoteProduction(input) {
      productionCalls += 1;
      delivered = true;
      return { status: "in_progress", promotionId: "rollback-pages-operation", deploymentId: "rollback-production", verifiedRouteCount: input.expectedRoutes.length };
    },
    async getStatus(input) {
      return delivered
        ? { status: "delivered", promotionId: input.promotionId, deploymentId: "rollback-production", verifiedRouteCount: input.expectedRoutes.length }
        : { status: "in_progress", promotionId: input.promotionId, deploymentId: "rollback-production", verifiedRouteCount: input.verifiedRouteCount ?? 0 };
    },
  };
  return { provider, previewInputs, get productionCalls() { return productionCalls; } };
}

function saveCoreAndOwnerOverlay(database: DatabaseSync): void {
  database.prepare("UPDATE owner_page_drafts SET content_json=? WHERE page_id=?")
    .run(JSON.stringify({ sections: [{ sectionId: "section-contact", content: { phone: "+15550000002" } }] }), pageId);
}

function addBranchPage(database: DatabaseSync): void {
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,branch_name,template,created_at,updated_at) VALUES ('publication-branch',?,'branch','Branch','professional','now','now')")
    .run(businessId);
  database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,content_json,updated_by_subject,updated_at) VALUES ('publication-branch',?,?,?,'now')")
    .run(businessId, JSON.stringify({ note: "branch-only content" }), owner.subject);
  database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES (?, 'publication-branch','profile',1,'admin','now')")
    .run(businessId);
  database.prepare("INSERT INTO page_sections (id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at) VALUES ('branch-section','publication-branch','contact','Branch',0,1,'contact','{\"phone\":\"branch-only content\"}','now','now')")
    .run();
}

function sqliteD1(database: DatabaseSync, options: {
  beforeBatch?: () => void;
  failAfterStatement?: number;
  phaseClaimReplacementChanges?: number;
} = {}): D1Database {
  const prepare = (sql: string): D1PreparedStatement => {
    let values: unknown[] = [];
    const statement: D1PreparedStatement = {
      bind: (...input) => { values = input; return statement; },
      first: async <T>() => database.prepare(sql).get(...values as never[]) as T | undefined ?? null,
      all: async <T>() => ({ success: true, results: database.prepare(sql).all(...values as never[]) as T[], meta: meta() }),
      run: async <T>() => {
        if (options.phaseClaimReplacementChanges !== undefined
          && sql.includes("UPDATE pages_target_phase_claims SET attempt_token")) {
          return { success: true, results: [], meta: { ...meta(), changes: options.phaseClaimReplacementChanges } } as D1Result<T>;
        }
        const result = database.prepare(sql).run(...values as never[]);
        return { success: true, results: [], meta: { ...meta(), changes: Number(result.changes) } } as D1Result<T>;
      },
    };
    return statement;
  };
  return {
    prepare,
    batch: async <T>(statements: D1PreparedStatement[]) => {
      options.beforeBatch?.();
      database.exec("BEGIN");
      try {
        const results: D1Result<T>[] = [];
        for (const [index, statement] of statements.entries()) {
          results.push(await statement.run<T>());
          if (options.failAfterStatement === index + 1) throw new Error("synthetic_batch_failure");
        }
        database.exec("COMMIT");
        return results;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function meta() {
  return { changes: 0, duration: 0, last_row_id: 0, rows_read: 0, rows_written: 0 };
}
