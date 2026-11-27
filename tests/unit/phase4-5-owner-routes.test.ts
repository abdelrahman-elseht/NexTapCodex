import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleOwnerRoute } from "../../workers/phase1-foundation/src/owner-service/routes";
import type { D1Database, D1PreparedStatement, D1Result, Env, R2Bucket } from "../../workers/phase1-foundation/src";

const databases: DatabaseSync[] = [];
const businessId = "business-owner-a";
const pageId = "page-owner-a";
const ownerIdentity = { issuer: "https://access.example", subject: "owner-subject", email: "owner@example.test" };
const staffIdentity = { issuer: "https://access.example", subject: "staff-subject", email: "staff@example.test" };
const revisions = { draft: 0, page: 0, grant: 0, assignment: 0 };

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
  vi.unstubAllGlobals();
});

describe("Phase 4.5 owner Worker routes", () => {
  it("keeps owner APIs private and separates page-read staff from preview and owner administration", async () => {
    const database = seededDatabase({ enabled: true, staff: true });
    const env = environment(database);
    const unauthenticated = await route("GET", "/owner/pages", env, null);
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("cache-control")).toContain("no-store");

    grant(database, "staff-membership", pageId, "page:read");
    const staffRead = await route("GET", `/owner/pages/${pageId}?businessId=${businessId}`, env, staffIdentity);
    expect(staffRead.status).toBe(200);
    expect(await body(staffRead)).toMatchObject({ sections: [{ editable: false }] });

    const staffPreview = await route("GET", `/owner/pages/${pageId}/preview?businessId=${businessId}`, env, staffIdentity);
    expect(staffPreview.status).toBe(403);
    const staffList = await route("GET", "/owner/staff?businessId=business-owner-a", env, staffIdentity);
    expect(staffList.status).toBe(403);
    expect(staffList.headers.get("cache-control")).toContain("no-store");
  });

  it.each([
    ["owner service disabled", { enabled: false, identityActive: true, membershipActive: true }, 503],
    ["owner identity disabled", { enabled: true, identityActive: false, membershipActive: true }, 404],
    ["owner membership disabled", { enabled: true, identityActive: true, membershipActive: false }, 404],
  ] as const)("denies page reads when %s", async (_scenario, options, expectedStatus) => {
    const database = seededDatabase(options);
    const response = await route("GET", `/owner/pages/${pageId}?businessId=${businessId}`, environment(database), ownerIdentity);
    expect(response.status).toBe(expectedStatus);
    expect(await body(response)).toHaveProperty("error");
  });

  it("does not reveal pages outside the caller's active business memberships", async () => {
    const database = seededDatabase({ enabled: true });
    insertBusinessPage(database, "business-owner-b", "page-owner-b");
    const response = await route("GET", "/owner/pages/page-owner-b?businessId=business-owner-a", environment(database), ownerIdentity);
    expect(response.status).toBe(404);
    expect(await body(response)).toEqual({ error: "not_found" });
  });

  it("projects assigned pages and keeps private preview read-only", async () => {
    const database = seededDatabase({ enabled: true });
    insertBranchPage(database);
    const env = environment(database);
    const list = await route("GET", "/owner/pages", env, ownerIdentity);
    expect(list.status).toBe(200);
    expect(await body(list)).toMatchObject({
      pages: [
        { businessId, pageId: "page-owner-branch", pageType: "branch", name: "Downtown", enabled: true },
        { businessId, pageId, pageType: "main", name: "Main page", enabled: true, published: false, revisions },
      ],
    });

    const before = database.prepare("SELECT revision,content_json FROM owner_page_drafts WHERE page_id=?").get(pageId);
    const auditBefore = Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action LIKE 'owner.%'").get()?.count);
    const preview = await route("GET", `/owner/pages/${pageId}/preview?businessId=${businessId}`, env, ownerIdentity);
    expect(preview.status).toBe(200);
    expect(preview.headers.get("cache-control")).toContain("private");
    expect(preview.headers.get("cache-control")).toContain("no-store");
    expect(await body(preview)).toMatchObject({ sections: [{ id: "section-contact", content: { phone: "+15550000001" } }] });
    expect(database.prepare("SELECT revision,content_json FROM owner_page_drafts WHERE page_id=?").get(pageId)).toEqual(before);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action LIKE 'owner.%'").get()?.count)).toBe(auditBefore);
  });

  it("includes active publication state in the page detail projection", async () => {
    const database = seededDatabase({ enabled: true });
    database.prepare(`INSERT INTO page_publications
      (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
      VALUES ('publication-owner-a',?,8,'{}','publications/page-owner-a/8.json','{}',?,'owner-subject','now','now')`)
      .run(pageId, "a".repeat(64));
    database.prepare("UPDATE business_pages SET published_publication_id='publication-owner-a' WHERE id=?").run(pageId);

    const response = await route("GET", `/owner/pages/${pageId}?businessId=${businessId}`, environment(database), ownerIdentity);

    expect(response.status).toBe(200);
    const projection = await body(response);
    expect(projection).toMatchObject({ published: true, publishedPublicationId: "publication-owner-a", publishedVersion: 8,
      publishedPageRevision: null, revisions, sections: [{ id: "section-contact" }] });
    expect(projection).not.toHaveProperty("publicationId");
  });

  it("projects the active published revision independently from the current draft revision", async () => {
    const database = seededDatabase({ enabled: true });
    database.prepare(`INSERT INTO publication_candidates
      (id,business_id,page_id,business_revision,page_revision,snapshot_json,created_by_subject,created_at)
      VALUES ('published-candidate',?,?,0,8,'{}','owner-subject','now')`)
      .run(businessId, pageId);
    database.prepare(`INSERT INTO page_publications
      (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
      VALUES ('pub_published-candidate',?,1,'{}','publications/page-owner-a/1.json','{}',?,'owner-subject','now','now')`)
      .run(pageId, "a".repeat(64));
    database.prepare("UPDATE business_pages SET published_publication_id='pub_published-candidate',draft_revision=9 WHERE id=?").run(pageId);

    const response = await route("GET", `/owner/pages/${pageId}?businessId=${businessId}`, environment(database), ownerIdentity);

    expect(await body(response)).toMatchObject({
      published: true,
      publishedPublicationId: "pub_published-candidate",
      publishedVersion: 1,
      publishedPageRevision: 8,
      revisions: { page: 9 },
    });
  });

  it.each([
    ["page read", `/owner/pages/${pageId}`],
    ["private preview", `/owner/pages/${pageId}/preview`],
  ])("requires matching business scope for %s", async (_label, path) => {
    const database = seededDatabase({ enabled: true });
    const env = environment(database);

    const missingBusiness = await route("GET", path, env, ownerIdentity);
    expect(missingBusiness.status).toBe(404);
    expect(await body(missingBusiness)).toEqual({ error: "not_found" });
    expect(missingBusiness.headers.get("cache-control")).toContain("no-store");

    const mismatchedBusiness = await route("GET", `${path}?businessId=business-owner-b`, env, ownerIdentity);
    expect(mismatchedBusiness.status).toBe(404);
    expect(await body(mismatchedBusiness)).toEqual({ error: "not_found" });
    expect(mismatchedBusiness.headers.get("cache-control")).toContain("no-store");
  });

  it("saves a draft with its receipt and audit, rejecting stale revisions without partial writes", async () => {
    const database = seededDatabase({ enabled: true });
    const env = environment(database);
    const request = draftRequest(revisions, "draft-key-1", { sections: [{ sectionId: "section-contact", content: { phone: "+15550000002" } }] });
    const saved = await route("PUT", `/owner/pages/${pageId}/draft`, env, ownerIdentity, request);
    expect(saved.status).toBe(200);
    expect(await body(saved)).toMatchObject({ ok: true, revisions: { draft: 1, page: 1, grant: 0, assignment: 0 } });
    expect(database.prepare("SELECT revision,content_json FROM owner_page_drafts WHERE page_id=?").get(pageId)).toMatchObject({
      revision: 1,
      content_json: JSON.stringify({ sections: [{ sectionId: "section-contact", content: { phone: "+15550000002" } }] }),
    });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='owner.save_draft'").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.draft_saved'").get()?.count)).toBe(1);

    const stale = await route("PUT", `/owner/pages/${pageId}/draft`, env, ownerIdentity,
      draftRequest(revisions, "draft-key-stale", { sections: [{ sectionId: "section-contact", content: { phone: "+15550000003" } }] }));
    expect(stale.status).toBe(409);
    expect(await body(stale)).toEqual({ error: "revision_conflict" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='owner.save_draft'").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.draft_saved'").get()?.count)).toBe(1);
  });

  it("accepts an aggregate draft exactly at 512 KiB", async () => {
    const database = seededDatabase({ enabled: true });
    const sectionIds = addContactSections(database, 32);
    const patch = { sections: sectionIds.map((sectionId) => ({ sectionId, content: { address: "" } })) };
    const initialBytes = new TextEncoder().encode(JSON.stringify(patch)).byteLength;
    let remainingBytes = 524288 - initialBytes;
    for (const section of patch.sections) {
      const valueLength = Math.min(16384, remainingBytes);
      section.content.address = "x".repeat(valueLength);
      remainingBytes -= valueLength;
    }
    expect(remainingBytes).toBe(0);
    expect(new TextEncoder().encode(JSON.stringify(patch)).byteLength).toBe(524288);

    const response = await route("PUT", `/owner/pages/${pageId}/draft`, environment(database), ownerIdentity,
      draftRequest(revisions, "draft-key-exact-byte-limit", patch));

    expect(response.status).toBe(200);
    expect(Number(database.prepare("SELECT revision FROM owner_page_drafts WHERE page_id=?").get(pageId)?.revision)).toBe(1);
  });

  it("accepts exactly 400 aggregate items", async () => {
    const database = seededDatabase({ enabled: true });
    const faqIds = addFaqSections(database, 4);
    const patch = { sections: faqIds.map((sectionId) => ({
      sectionId,
      content: { items: Array.from({ length: 100 }, (_, index) => ({ question: `Q${index}`, answer: `A${index}` })) },
    })) };

    const response = await route("PUT", `/owner/pages/${pageId}/draft`, environment(database), ownerIdentity,
      draftRequest(revisions, "draft-key-exact-item-limit", patch));

    expect(response.status).toBe(200);
    expect(Number(database.prepare("SELECT revision FROM owner_page_drafts WHERE page_id=?").get(pageId)?.revision)).toBe(1);
  });

  it("rejects aggregate byte and item overflow without writing revisions, receipts, or audits", async () => {
    const database = seededDatabase({ enabled: true });
    addContactSections(database, 32);
    const bytePatch = { sections: Array.from({ length: 32 }, (_, index) => ({
      sectionId: index === 0 ? "section-contact" : `section-contact-${index}`,
      content: { address: "x".repeat(16384) },
    })) };
    const beforeByteReject = draftWriteSnapshot(database);
    const tooLarge = await route("PUT", `/owner/pages/${pageId}/draft`, environment(database), ownerIdentity,
      draftRequest(revisions, "draft-key-over-byte-limit", bytePatch));
    expect(tooLarge.status).toBe(422);
    expect(await body(tooLarge)).toEqual({ error: "invalid_content" });
    expect(draftWriteSnapshot(database)).toEqual(beforeByteReject);

    const faqIds = addFaqSections(database, 5);
    const itemPatch = { sections: faqIds.map((sectionId, index) => ({
      sectionId,
      content: { items: Array.from({ length: index === faqIds.length - 1 ? 1 : 100 }, (_, item) => ({
        question: `Q${item}`, answer: `A${item}`,
      })) },
    })) };
    const beforeItemReject = draftWriteSnapshot(database);
    const tooManyItems = await route("PUT", `/owner/pages/${pageId}/draft`, environment(database), ownerIdentity,
      draftRequest(revisions, "draft-key-over-item-limit", itemPatch));
    expect(tooManyItems.status).toBe(422);
    expect(await body(tooManyItems)).toEqual({ error: "invalid_content" });
    expect(draftWriteSnapshot(database)).toEqual(beforeItemReject);
  });

  it("replays same-key draft saves and rejects changed payloads without token leakage", async () => {
    const database = seededDatabase({ enabled: true });
    const env = environment(database);
    const original = draftRequest(revisions, "draft-key-replay", { sections: [{ sectionId: "section-contact", content: { phone: "+15550000004" } }] });
    const first = await route("PUT", `/owner/pages/${pageId}/draft`, env, ownerIdentity, original);
    const replay = await route("PUT", `/owner/pages/${pageId}/draft`, env, ownerIdentity, original);
    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(await body(replay)).toMatchObject({ revisions: { draft: 1, page: 1 } });

    const conflict = await route("PUT", `/owner/pages/${pageId}/draft`, env, ownerIdentity,
      draftRequest(revisions, "draft-key-replay", { sections: [{ sectionId: "section-contact", content: { phone: "+15550000005" } }] }));
    expect(conflict.status).toBe(409);
    expect(JSON.stringify(await body(conflict))).not.toMatch(/token|object_key|pending\//i);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.draft_saved'").get()?.count)).toBe(1);
  });

  it("requires the complete revision fence before accepting a publish request", async () => {
    const database = seededDatabase({ enabled: true });
    const env = environment(database);
    const receiptsBefore = Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count);
    const auditsBefore = Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action LIKE 'owner.%'").get()?.count);

    const missingFence = await route("POST", `/owner/pages/${pageId}/publish`, env, ownerIdentity, {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ businessId }),
    });
    expect(missingFence.status).toBe(400);
    expect(await body(missingFence)).toEqual({ error: "invalid_request" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(receiptsBefore);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action LIKE 'owner.%'").get()?.count)).toBe(auditsBefore);

    const fenced = await route("POST", `/owner/pages/${pageId}/publish`, env, ownerIdentity, {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ businessId, expectedRevisions: revisions }),
    });
    expect(fenced.status).toBe(503);
    expect(await body(fenced)).toEqual({ error: "promotion_unavailable", recoverable: true });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()?.count)).toBe(receiptsBefore);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action LIKE 'owner.%'").get()?.count)).toBe(auditsBefore);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM publication_candidates").get()?.count)).toBe(0);
  });

  it("commits an invitation before delivery and leaves a resend path when the provider fails", async () => {
    const database = seededDatabase({ enabled: true });
    const fetchMock = vi.fn(async () => new Response("provider unavailable", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    const env = { ...environment(database), RESEND_API_KEY: "test-key", OWNER_INVITATION_FROM: "NexTap <owner@example.test>" } as Env;
    const invitationRequest = {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": "invite-key-1" },
      body: JSON.stringify({
        businessId,
        email: "staff@example.test",
        role: "staff",
        pageIds: [pageId],
        capabilities: ["page:read"],
        expectedGrantRevision: 0,
      }),
    };
    const response = await route("POST", "/owner/invitations", env, ownerIdentity, invitationRequest);
    const retry = await route("POST", "/owner/invitations", env, ownerIdentity, invitationRequest);
    expect(response.status).toBe(503);
    expect(await body(response)).toEqual({ error: "delivery_unavailable" });
    expect(retry.status).toBe(503);
    expect(await body(retry)).toEqual({ error: "delivery_unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='owner.issue_invitation'").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.invitation_issued'").get()?.count)).toBe(1);
    const receipt = JSON.parse(String(database.prepare("SELECT result_json FROM owner_operation_receipts WHERE operation='owner.issue_invitation'").get()?.result_json)) as Record<string, unknown>;
    expect(receipt.deliveryStatus).toBe("failed");
    expect(JSON.stringify(receipt)).not.toMatch(/token|secret/i);

    const invitationId = String(receipt.invitationId);
    fetchMock.mockResolvedValue(new Response("", { status: 200 }));
    const recovered = await route("POST", `/owner/invitations/${invitationId}/resend`, env, ownerIdentity, {
      headers: { "idempotency-key": "invite-recovery-1", "x-owner-expected-grant-revision": "1" },
    });
    expect(recovered.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()?.count)).toBe(2);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations WHERE revoked_at IS NULL").get()?.count)).toBe(1);
  });

  it("recovers a failed resend through a fresh resend key and rotates the invalid token", async () => {
    const database = seededDatabase({ enabled: true });
    const sentTokens: string[] = [];
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as { text: string };
      sentTokens.push(payload.text.match(/code is:\n\n([A-Za-z0-9_-]+)/)?.[1] ?? "");
      return new Response("provider unavailable", { status: sentTokens.length === 2 ? 503 : 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const env = { ...environment(database), RESEND_API_KEY: "test-key", OWNER_INVITATION_FROM: "NexTap <owner@example.test>" } as Env;
    const issued = await route("POST", "/owner/invitations", env, ownerIdentity, {
      headers: { "content-type": "application/json", "idempotency-key": "resend-recovery-issue" },
      body: JSON.stringify({ businessId, email: "staff@example.test", role: "staff", pageIds: [pageId],
        capabilities: ["page:read"], expectedGrantRevision: 0 }),
    });
    expect(issued.status).toBe(200);
    const originalId = String((await body(issued)).invitationId);

    const failedResend = await route("POST", `/owner/invitations/${originalId}/resend`, env, ownerIdentity, {
      headers: { "idempotency-key": "resend-recovery-1", "x-owner-expected-grant-revision": "1" },
    });
    expect(failedResend.status).toBe(503);
    const failedReceipt = JSON.parse(String(database.prepare("SELECT result_json FROM owner_operation_receipts WHERE operation='owner.resend_invitation' AND idempotency_key='resend-recovery-1'").get()?.result_json)) as Record<string, unknown>;
    expect(failedReceipt.deliveryStatus).toBe("failed");
    const failedReplacementId = String(failedReceipt.invitationId);

    const retried = await route("POST", `/owner/invitations/${failedReplacementId}/resend`, env, ownerIdentity, {
      headers: { "idempotency-key": "resend-recovery-2", "x-owner-expected-grant-revision": "2" },
    });
    expect(retried.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sentTokens.every(Boolean)).toBe(true);
    const rows = database.prepare("SELECT token_sha256 AS digest,revoked_at AS revokedAt FROM owner_invitations ORDER BY created_at").all() as Array<{ digest: string; revokedAt: string | null }>;
    expect(rows).toHaveLength(3);
    expect(rows[0].revokedAt).not.toBeNull();
    expect(rows[1].revokedAt).not.toBeNull();
    expect(rows[2].revokedAt).toBeNull();
    expect(rows.map((row) => row.digest)).toEqual(sentTokens.map((token) => createHash("sha256").update(token).digest("hex")));
  });

  it("sends only once when concurrent resend requests share an idempotency key", async () => {
    const database = seededDatabase({ enabled: true });
    const fetchMock = vi.fn(async () => new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const env = { ...environment(database), RESEND_API_KEY: "test-key", OWNER_INVITATION_FROM: "NexTap <owner@example.test>" } as Env;
    const issued = await route("POST", "/owner/invitations", env, ownerIdentity, {
      headers: { "content-type": "application/json", "idempotency-key": "resend-race-issue" },
      body: JSON.stringify({ businessId, email: "staff@example.test", role: "staff", pageIds: [pageId],
        capabilities: ["page:read"], expectedGrantRevision: 0 }),
    });
    const invitationId = String((await body(issued)).invitationId);
    fetchMock.mockClear();
    const resendRequest = () => route("POST", `/owner/invitations/${invitationId}/resend`, env, ownerIdentity, {
      headers: { "idempotency-key": "resend-race-1", "x-owner-expected-grant-revision": "1" },
    });
    const responses = await Promise.all([resendRequest(), resendRequest()]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations").get()?.count)).toBe(2);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_invitations WHERE revoked_at IS NULL").get()?.count)).toBe(1);
  });

  it("stores valid uploads privately and rejects invalid image bytes before writing", async () => {
    const database = seededDatabase({ enabled: true });
    const bucket = trackedBucket();
    const env = environment(database, bucket);
    const uploadPath = `/owner/pages/${pageId}/media?businessId=${businessId}&moduleId=profile`;
    const headers = {
      "content-type": "image/png",
      "idempotency-key": "upload-valid-1",
      "x-owner-expected-draft-revision": "0",
      "x-owner-expected-page-revision": "0",
      "x-owner-expected-grant-revision": "0",
      "x-owner-expected-assignment-revision": "0",
    };
    const accepted = await route("POST", uploadPath, env, ownerIdentity, {
      headers,
      body: imageBody(pngImage(1, 1)),
    });
    expect(accepted.status).toBe(200);
    const acceptedBody = await body(accepted);
    expect(acceptedBody).toMatchObject({ ok: true, mediaAsset: { contentType: "image/png", width: 1, height: 1 } });
    expect(JSON.stringify(acceptedBody)).not.toMatch(/object_key|pending\//i);
    expect(bucket.puts).toBe(1);
    expect(bucket.keys[0]).toMatch(/^pending\/business-owner-a\//);
    expect(bucket.metadata[0]).toEqual({ contentType: "image/png", cacheControl: "private, no-store" });
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM media_assets").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='media.upload'").get()?.count)).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='media.uploaded'").get()?.count)).toBe(1);

    const mediaAssetId = String(acceptedBody.mediaAsset && (acceptedBody.mediaAsset as { id: string }).id);
    const previewUrl = `/owner/media/${mediaAssetId}?businessId=${businessId}&pageId=${pageId}`;
    const privatePreview = await route("GET", previewUrl, env, ownerIdentity);
    expect(privatePreview.status).toBe(200);
    expect(privatePreview.headers.get("content-type")).toBe("image/png");
    expect(privatePreview.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(privatePreview.headers.get("x-content-type-options")).toBe("nosniff");
    expect(privatePreview.headers.get("content-security-policy")).toContain("sandbox");
    expect(privatePreview.headers.get("access-control-allow-origin")).toBeNull();
    expect(new Uint8Array(await privatePreview.arrayBuffer())).toEqual(pngImage(1, 1));
    expect((await route("GET", `/owner/media/${mediaAssetId}?businessId=business-owner-b&pageId=${pageId}`, env, ownerIdentity)).status).toBe(404);
    expect((await route("GET", `/owner/media/${mediaAssetId}?businessId=${businessId}&pageId=page-owner-branch`, env, ownerIdentity)).status).toBe(404);
    expect((await route("GET", `/owner/media/${mediaAssetId}?businessId=${businessId}&pageId=${pageId}`, env, staffIdentity)).status).toBe(403);

    const replay = await route("POST", uploadPath, env, ownerIdentity, { headers, body: imageBody(pngImage(1, 1)) });
    expect(replay.status).toBe(200);
    expect(await body(replay)).toEqual(acceptedBody);
    expect(bucket.puts).toBe(1);
    const conflict = await route("POST", uploadPath, env, ownerIdentity, { headers, body: imageBody(pngImage(2, 1)) });
    expect(conflict.status).toBe(409);
    expect(await body(conflict)).toEqual({ error: "idempotency_conflict" });
    expect(bucket.puts).toBe(1);

    const invalidImages = [
      { name: "invalid signature", headers: { ...headers, "idempotency-key": "upload-invalid-1" }, body: "not an image", status: 422, error: "invalid_still_image" },
      { name: "declared MIME mismatch", headers: { ...headers, "content-type": "image/jpeg", "idempotency-key": "upload-mime-1" }, body: imageBody(pngImage(1, 1)), status: 422, error: "invalid_still_image" },
      { name: "dimension limit", headers: { ...headers, "idempotency-key": "upload-dimensions-1" }, body: imageBody(pngImage(4097, 1)), status: 422, error: "image_dimensions_exceeded" },
      { name: "pixel limit", headers: { ...headers, "idempotency-key": "upload-pixels-1" }, body: imageBody(pngImage(2049, 2049)), status: 422, error: "image_dimensions_exceeded" },
    ] as const;
    for (const scenario of invalidImages) {
      const invalid = await route("POST", uploadPath, env, ownerIdentity, { headers: scenario.headers, body: scenario.body });
      expect(invalid.status, scenario.name).toBe(scenario.status);
      expect(await body(invalid), scenario.name).toEqual({ error: scenario.error });
    }
    expect(bucket.puts).toBe(1);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM media_assets").get()?.count)).toBe(1);

    const stale = await route("POST", uploadPath, env, ownerIdentity, {
      headers: { ...headers, "idempotency-key": "upload-stale-1", "x-owner-expected-page-revision": "1" },
      body: imageBody(pngImage(1, 1)),
    });
    expect(stale.status).toBe(409);
    expect(await body(stale)).toEqual({ error: "revision_conflict" });
    expect(bucket.puts).toBe(1);

    const tooLarge = await route("POST", uploadPath, env, ownerIdentity, {
      headers: { ...headers, "idempotency-key": "upload-large-1" },
      body: imageBody(new Uint8Array(3 * 1024 * 1024 + 1)),
    });
    expect(tooLarge.status).toBe(413);
    expect(bucket.puts).toBe(1);

    const legacyKey = `pending/${businessId}/legacy.png`;
    database.prepare(`INSERT INTO media_assets(id,business_id,owner_page_id,object_key,content_type,size_bytes,sha256,created_at)
      VALUES('legacy-media',?,NULL,?,'image/png',45,NULL,'now')`).run(businessId, legacyKey);
    await bucket.put(legacyKey, imageBody(pngImage(1, 1)), { httpMetadata: { contentType: "image/png" } });
    const legacyPreview = await route("GET", `/owner/media/legacy-media?businessId=${businessId}&pageId=${pageId}`, env, ownerIdentity);
    expect(legacyPreview.status).toBe(200);
    expect(new Uint8Array(await legacyPreview.arrayBuffer())).toEqual(pngImage(1, 1));
  });

  it("compensates a private R2 write when the D1 metadata batch fails", async () => {
    const database = seededDatabase({ enabled: true });
    const bucket = trackedBucket();
    const env = environment(database, bucket, { failBatch: true });
    const response = await route("POST", `/owner/pages/${pageId}/media?businessId=${businessId}&moduleId=profile`, env, ownerIdentity, {
      headers: {
        "content-type": "image/png",
        "idempotency-key": "upload-d1-failure",
        "x-owner-expected-draft-revision": "0",
        "x-owner-expected-page-revision": "0",
        "x-owner-expected-grant-revision": "0",
        "x-owner-expected-assignment-revision": "0",
      },
      body: imageBody(pngImage(1, 1)),
    });
    expect(response.status).toBe(503);
    const serialized = JSON.stringify(await body(response));
    expect(serialized).toBe(JSON.stringify({ error: "upload_failed" }));
    expect(serialized).not.toMatch(/object_key|pending\/|assetId|asset_id/i);
    expect(bucket.puts).toBe(1);
    expect(bucket.deletes).toBe(1);
    expect(bucket.heads).toBe(1);
    expect(bucket.objectCount).toBe(0);
    expect(await bucket.head(bucket.keys[0])).toBeNull();
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM media_assets").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='media.upload'").get()?.count)).toBe(0);
  });

  it("rejects an image when the Images binding cannot fully decode it before private storage", async () => {
    const database = seededDatabase({ enabled: true });
    const bucket = trackedBucket();
    const env = environment(database, bucket, { imageDecodeFails: true });
    const response = await route("POST", `/owner/pages/${pageId}/media?businessId=${businessId}&moduleId=profile`, env, ownerIdentity, {
      headers: {
        "content-type": "image/png", "idempotency-key": "upload-decode-failure",
        "x-owner-expected-draft-revision": "0", "x-owner-expected-page-revision": "0",
        "x-owner-expected-grant-revision": "0", "x-owner-expected-assignment-revision": "0",
      },
      body: imageBody(pngImage(1, 1)),
    });
    expect(response.status).toBe(503);
    expect(await body(response)).toEqual({ error: "upload_failed" });
    expect(bucket.puts).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM media_assets").get()?.count)).toBe(0);
  });

  it("keeps cleanup failures generic when R2 still reports the object after delete", async () => {
    const database = seededDatabase({ enabled: true });
    const bucket = trackedBucket();
    bucket.retainAfterDelete = true;
    const env = environment(database, bucket, { failBatch: true });
    const response = await route("POST", `/owner/pages/${pageId}/media?businessId=${businessId}&moduleId=profile`, env, ownerIdentity, {
      headers: {
        "content-type": "image/png",
        "idempotency-key": "upload-cleanup-still-present",
        "x-owner-expected-draft-revision": "0",
        "x-owner-expected-page-revision": "0",
        "x-owner-expected-grant-revision": "0",
        "x-owner-expected-assignment-revision": "0",
      },
      body: imageBody(pngImage(1, 1)),
    });

    expect(response.status).toBe(503);
    const serialized = JSON.stringify(await body(response));
    expect(serialized).toBe(JSON.stringify({ error: "upload_failed" }));
    expect(serialized).not.toContain(bucket.keys[0]);
    expect(serialized).not.toMatch(/object_key|pending\/|assetId|asset_id/i);
    expect(bucket.puts).toBe(1);
    expect(bucket.deletes).toBe(2);
    expect(bucket.heads).toBe(2);
    expect(bucket.objectCount).toBe(1);
    expect(await bucket.head(bucket.keys[0])).not.toBeNull();
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM media_assets").get()?.count)).toBe(0);
    expect(Number(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='media.upload'").get()?.count)).toBe(0);
  });
});

describe("Phase 4.5 invitation redemption", () => {
  const invitedIdentity = { ...ownerIdentity, subject: "invited-subject", email: "Invited@EXAMPLE.TEST" };
  const token = "test_token_".padEnd(43, "A");
  const targetBusiness = "business-owner-b";
  const targetPage = "page-owner-b";
  const redemptionPath = "/owner/invitations/redeem";

  function prepareInvitation(options: { role?: "owner" | "staff"; expiresAt?: string; revokedAt?: string } = {}) {
    const database = seededDatabase({ enabled: true });
    insertBusinessPage(database, targetBusiness, targetPage);
    database.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_by_subject,updated_at) VALUES (?,1,3,'admin','now')")
      .run(targetBusiness);
    database.prepare(`INSERT INTO owner_invitations
       (id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,revoked_at,created_at)
      VALUES ('test-invitation',?,?,?,?,?,'admin',?,?,'now')`)
      .run(targetBusiness, "Invited@example.test", "Invited@example.test", options.role ?? "owner",
        createHash("sha256").update(token).digest("hex"), options.expiresAt ?? new Date(Date.now() + 60_000).toISOString(),
        options.revokedAt ?? null);
    return { database, env: environment(database) };
  }

  function redeem(env: Env, identity: typeof ownerIdentity | null = invitedIdentity, options: { key?: string; revision?: number; token?: string; origin?: string } = {}) {
    return route("POST", redemptionPath, env, identity, {
      headers: { "Content-Type": "application/json", "Idempotency-Key": options.key ?? "redeem-operation",
        Origin: options.origin ?? "https://owner.example.test" },
      body: JSON.stringify({ token: options.token ?? token, expectedGrantRevision: options.revision ?? 3 }),
    });
  }

  it("binds verified email and grants access only to the invited business, with a redacted idempotent receipt", async () => {
    const { database, env } = prepareInvitation();
    expect(await body(await route("GET", "/owner/pages", env, invitedIdentity))).toEqual({ pages: [] });
    const accepted = await redeem(env);
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get("cache-control")).toContain("no-store");
    const result = await body(accepted);
    expect(result).toEqual({ ok: true, identityId: expect.any(String), membershipId: expect.any(String), grantRevision: 4 });
    const listing = await body(await route("GET", "/owner/pages", env, invitedIdentity));
    expect(listing.pages).toEqual([expect.objectContaining({ pageId: targetPage, businessId: targetBusiness })]);
    expect((await route("GET", `/owner/pages/${pageId}?businessId=${businessId}`, env, invitedIdentity)).status).toBe(404);
    expect(await body(await redeem(env))).toEqual(result);
    expect(await body(await redeem(env, invitedIdentity, { key: "second-redemption" }))).toEqual({ error: "invitation_invalid" });
    expect(await body(await redeem(env, invitedIdentity, { revision: 4 }))).toEqual({ error: "idempotency_conflict" });

    const receipt = database.prepare("SELECT actor_subject, result_json FROM owner_operation_receipts WHERE entity_id=?").get(String(result.membershipId));
    const event = database.prepare("SELECT actor_subject, details_json FROM audit_events WHERE action='owner.invitation_redeemed'").get();
    for (const record of [result, receipt, event]) {
      expect(JSON.stringify(record)).not.toContain(token);
      expect(JSON.stringify(record)).not.toContain("Invited@");
    }
    expect(event).toEqual({ actor_subject: invitedIdentity.subject, details_json: JSON.stringify({ businessId: targetBusiness, role: "owner" }) });
  });

  it("replays the committed receipt when another request wins the batch race", async () => {
    const { database } = prepareInvitation();
    const env = environment(database, trackedBucket(), { raceBatch: "redeem-operation" });

    const response = await redeem(env);

    expect(response.status).toBe(200);
    expect(await body(response)).toMatchObject({ ok: true, grantRevision: 4 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM owner_memberships WHERE business_id=?").get(targetBusiness)).toEqual({ count: 1 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.invitation_redeemed'").get()).toEqual({ count: 1 });
  });

  it("reuses an active exact identity for another business and starts an invited staff member with zero grants", async () => {
    const { database, env } = prepareInvitation({ role: "staff" });
    database.prepare("UPDATE owner_identities SET issuer=?,subject=?,email=?,email_key=? WHERE id='owner-identity'")
      .run(invitedIdentity.issuer, invitedIdentity.subject, invitedIdentity.email, "Invited@example.test");
    const accepted = await redeem(env);
    expect(accepted.status).toBe(200);
    expect(await body(accepted)).toMatchObject({ identityId: "owner-identity" });
    expect(await body(await route("GET", "/owner/pages", env, invitedIdentity)))
      .toEqual({ pages: [expect.objectContaining({ businessId })] });
    expect(database.prepare("SELECT role FROM owner_memberships WHERE business_id=?").get(targetBusiness)).toEqual({ role: "staff" });
    expect(database.prepare("SELECT COUNT(*) AS count FROM owner_page_grants").get()).toEqual({ count: 0 });
  });

  it.each([
    ["anonymous", null, {}, {}, 401, "unauthorized"],
    ["different local-part capitalization", { ...invitedIdentity, email: "invited@example.test" }, {}, {}, 404, "invitation_invalid"],
    ["provider alias", { ...invitedIdentity, email: "Invited+test@example.test" }, {}, {}, 404, "invitation_invalid"],
    ["unknown token", invitedIdentity, { token: "x".repeat(43) }, {}, 404, "invitation_invalid"],
    ["expired", invitedIdentity, {}, { expiresAt: "2020-01-01T00:00:00Z" }, 404, "invitation_invalid"],
    ["revoked", invitedIdentity, {}, { revokedAt: "2020-01-01T00:00:00Z" }, 404, "invitation_invalid"],
    ["stale grant revision", invitedIdentity, { revision: 2 }, {}, 409, "revision_conflict"],
    ["cross-origin", invitedIdentity, { origin: "https://other.example.test" }, {}, 403, "forbidden"],
  ] as const)("denies %s without changing identity, grant revision, or invitation state", async (_scenario, identity, input, seed, status, error) => {
    const { database, env } = prepareInvitation(seed);
    const response = await redeem(env, identity, input);
    expect(response.status).toBe(status);
    expect(await body(response)).toEqual({ error });
    expect(database.prepare("SELECT COUNT(*) AS count FROM owner_identities WHERE subject=?").get(invitedIdentity.subject)).toEqual({ count: 0 });
    expect(database.prepare("SELECT grant_revision FROM owner_service_settings WHERE business_id=?").get(targetBusiness)).toEqual({ grant_revision: 3 });
    expect(database.prepare("SELECT redeemed_at FROM owner_invitations").get()).toEqual({ redeemed_at: null });
  });

  it("treats disabled service and a revoked identity as invalid", async () => {
    const { database, env } = prepareInvitation();
    database.prepare("UPDATE owner_service_settings SET enabled=0 WHERE business_id=?").run(targetBusiness);
    expect(await body(await redeem(env))).toEqual({ error: "invitation_invalid" });
    database.prepare("UPDATE owner_service_settings SET enabled=1 WHERE business_id=?").run(targetBusiness);
    database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,active,created_at,updated_at) VALUES ('revoked',?,?,?,?,0,'now','now')")
      .run(invitedIdentity.issuer, invitedIdentity.subject, invitedIdentity.email, "Invited@example.test");
    expect(await body(await redeem(env))).toEqual({ error: "invitation_invalid" });
    expect(database.prepare("SELECT active FROM owner_identities WHERE id='revoked'").get()).toEqual({ active: 0 });
  });

  it("rolls back invitation consumption, membership, and receipt when the audit insert fails", async () => {
    const { database, env } = prepareInvitation();
    database.exec(`CREATE TRIGGER reject_audit BEFORE INSERT ON audit_events
      WHEN NEW.action='owner.invitation_redeemed'
      BEGIN SELECT RAISE(ABORT, 'synthetic audit failure'); END`);
    expect(await body(await redeem(env))).toEqual({ error: "storage_unavailable" });
    expect(await body(await route("GET", "/owner/pages", env, invitedIdentity))).toEqual({ pages: [] });
    expect(database.prepare("SELECT redeemed_at FROM owner_invitations").get()).toEqual({ redeemed_at: null });
    expect(database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts").get()).toEqual({ count: 0 });
    database.exec("DROP TRIGGER reject_audit");
    expect((await redeem(env)).status).toBe(200);
  });
});

type SeedOptions = { enabled?: boolean; identityActive?: boolean; membershipActive?: boolean; staff?: boolean };

function seededDatabase(options: SeedOptions): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  databases.push(database);
  for (let migration = 1; migration <= 18; migration += 1) {
    const prefix = String(migration).padStart(4, "0");
    const name = readdirSync("infra/cloudflare/d1/migrations").find((migrationName) => migrationName.startsWith(`${prefix}_`));
    if (!name) throw new Error(`Missing migration ${prefix}`);
    database.exec(readFileSync(`infra/cloudflare/d1/migrations/${name}`, "utf8"));
  }
  database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES (?, 'Fixture','services','active','now','now')").run(businessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES (?,?,'main','professional','now','now')").run(pageId, businessId);
  database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,active,created_at,updated_at) VALUES ('owner-identity',?,?,?,?,?,'now','now')")
    .run(ownerIdentity.issuer, ownerIdentity.subject, ownerIdentity.email, ownerIdentity.email, options.identityActive === false ? 0 : 1);
  database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,active,created_at,updated_at) VALUES ('owner-membership',?,'owner-identity','owner',?,'now','now')")
    .run(businessId, options.membershipActive === false ? 0 : 1);
  if (options.enabled) database.prepare("INSERT INTO owner_service_settings (business_id,enabled,updated_by_subject,updated_at) VALUES (?,1,'admin','now')").run(businessId);
  database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,'owner-subject','now')").run(pageId, businessId);
  database.prepare("INSERT INTO page_assignment_revisions (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,'admin','now')").run(pageId, businessId);
  database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES (?,?, 'profile',1,'admin','now')").run(businessId, pageId);
  database.prepare("INSERT INTO page_sections (id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at) VALUES ('section-contact',?,'contact','Contact',0,1,'contact','{\"phone\":\"+15550000001\"}','now','now')").run(pageId);
  if (options.staff) {
    database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('staff-identity',?,?,? ,?,'now','now')")
      .run(staffIdentity.issuer, staffIdentity.subject, staffIdentity.email, staffIdentity.email);
    database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('staff-membership',?,'staff-identity','staff','now','now')").run(businessId);
  }
  return database;
}

function insertBusinessPage(database: DatabaseSync, targetBusinessId: string, targetPageId: string): void {
  database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES (?, 'Other','services','active','now','now')").run(targetBusinessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES (?,?,'main','professional','now','now')").run(targetPageId, targetBusinessId);
}

function insertBranchPage(database: DatabaseSync): void {
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,branch_name,template,created_at,updated_at) VALUES ('page-owner-branch',?,'branch','Downtown','professional','now','now')").run(businessId);
  database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES ('page-owner-branch',?,'owner-subject','now')").run(businessId);
}

function addContactSections(database: DatabaseSync, count: number): string[] {
  const ids = Array.from({ length: count }, (_, index) => index === 0 ? "section-contact" : `section-contact-${index}`);
  for (const [index, id] of ids.entries()) {
    if (index === 0) continue;
    database.prepare(`INSERT INTO page_sections
      (id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at)
      VALUES (?,?,?, ?,?,1,'contact','{}','now','now')`).run(id, pageId, `contact-${index}`, `Contact ${index}`, index);
  }
  return ids;
}

function addFaqSections(database: DatabaseSync, count: number): string[] {
  const ids = Array.from({ length: count }, (_, index) => `section-faq-${index}`);
  for (const [index, id] of ids.entries()) {
    database.prepare(`INSERT INTO page_sections
      (id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at)
      VALUES (?,?,?, ?,?,1,'faq','{}','now','now')`).run(id, pageId, `faq-${index}`, `FAQ ${index}`, 100 + index);
  }
  return ids;
}

function draftWriteSnapshot(database: DatabaseSync) {
  return {
    pageRevision: database.prepare("SELECT draft_revision FROM business_pages WHERE id=?").get(pageId),
    draft: database.prepare("SELECT revision,content_json FROM owner_page_drafts WHERE page_id=?").get(pageId),
    receipts: database.prepare("SELECT COUNT(*) AS count FROM owner_operation_receipts WHERE operation='owner.save_draft'").get(),
    audits: database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='owner.draft_saved'").get(),
  };
}

function grant(database: DatabaseSync, membershipId: string, targetPageId: string, capability: string): void {
  database.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,granted_by_subject,created_at) VALUES (?,?,?,?,'owner-subject','now')")
    .run(membershipId, businessId, targetPageId, capability);
}

function draftRequest(expectedRevisions: typeof revisions, idempotencyKey: string, patch: Record<string, unknown>) {
  return {
    method: "PUT",
    headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
    body: JSON.stringify({ businessId, expectedRevisions, patch }),
  };
}

function route(
  method: string,
  path: string,
  env: Env,
  identity: typeof ownerIdentity | typeof staffIdentity | null,
  init: RequestInit = {},
): Promise<Response> {
  return handleOwnerRoute(new Request(`https://owner.example.test${path}`, { ...init, method }), env, async () => identity)
    .then((response) => {
      if (!response) throw new Error(`Owner route did not handle ${path}`);
      return response;
    });
}

function environment(
  database: DatabaseSync,
  bucket = trackedBucket(),
  options: { failBatch?: boolean; imageDecodeFails?: boolean; raceBatch?: string } = {},
): Env {
  return {
    APP_ENV: "development",
    ACCESS_TEAM_DOMAIN: "access.example",
    ACCESS_AUD: "staff-audience",
    OWNER_ACCESS_AUD: "owner-audience",
    NEXTAP_DB: sqliteD1(database, options),
    NEXTAP_PRIVATE_MEDIA: bucket,
    NEXTAP_PUBLIC_MEDIA: bucket,
    NEXTAP_IMAGES: {
      input: (stream: ReadableStream<Uint8Array>) => ({
        transform: () => ({ output: () => ({ response: async () => {
          const reader = stream.getReader();
          await reader.read();
          if (options.imageDecodeFails) throw new Error("decoder rejected source");
          return new Response(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]), {
            headers: { "content-type": "image/webp" },
          });
        } }) }),
      }),
    },
  } as unknown as Env;
}

function sqliteD1(database: DatabaseSync, options: { failBatch?: boolean; raceBatch?: string } = {}): D1Database {
  const prepare = (sql: string): D1PreparedStatement => {
    let values: unknown[] = [];
    const statement: D1PreparedStatement = {
      bind: (...input) => { values = input; return statement; },
      first: async <T>() => database.prepare(sql).get(...values as never[]) as T | undefined ?? null,
      all: async <T>() => ({ success: true, results: database.prepare(sql).all(...values as never[]) as T[], meta: meta() }),
      run: async <T>() => {
        const result = database.prepare(sql).run(...values as never[]);
        return { success: true, results: [], meta: { ...meta(), changes: Number(result.changes) } } as D1Result<T>;
      },
    };
    return statement;
  };
  return {
    prepare,
    batch: async <T>(statements: D1PreparedStatement[]) => {
      if (options.failBatch) {
        options.failBatch = false;
        throw new Error("Synthetic D1 batch failure");
      }
      if (options.raceBatch) {
        const raceKey = options.raceBatch;
        delete options.raceBatch;
        await runBatch(statements);
        database.prepare(`UPDATE owner_operation_receipts SET operation_id='competing-operation'
          WHERE operation='owner.redeem_invitation' AND idempotency_key=?`).run(raceKey);
      }
      return runBatch(statements);
    },
  };
  async function runBatch<T>(statements: D1PreparedStatement[]) {
    database.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run<T>());
      database.exec("COMMIT");
      return results;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }
  function meta() { return { changes: 0, duration: 0, last_row_id: 0, rows_read: 0, rows_written: 0 }; }
}

function body(response: Response): Promise<Record<string, unknown>> {
  return response.json() as Promise<Record<string, unknown>>;
}

function pngImage(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(45);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes[24] = 8;
  bytes[25] = 2;
  bytes.set([0x49, 0x45, 0x4e, 0x44], 37);
  return bytes;
}

function imageBody(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function trackedBucket(): R2Bucket & {
  keys: string[];
  metadata: unknown[];
  puts: number;
  deletes: number;
  heads: number;
  objectCount: number;
  retainAfterDelete: boolean;
} {
  const objects = new Map<string, Uint8Array>();
  const keys: string[] = [];
  const metadata: unknown[] = [];
  let puts = 0;
  let deletes = 0;
  let heads = 0;
  let retainAfterDelete = false;
  return {
    keys,
    metadata,
    get puts() { return puts; },
    get deletes() { return deletes; },
    get heads() { return heads; },
    get objectCount() { return objects.size; },
    get retainAfterDelete() { return retainAfterDelete; },
    set retainAfterDelete(value: boolean) { retainAfterDelete = value; },
    get: async (key) => {
      const bytes = objects.get(key);
      if (!bytes) return null;
      return {
        key, size: bytes.byteLength, etag: "fixture", httpEtag: '"fixture"', body: new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } }),
        writeHttpMetadata: (headers) => { headers.set("content-type", "image/png"); },
      };
    },
    put: async (key, value, options) => {
      const bytes = value instanceof Uint8Array ? value : value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array();
      objects.set(key, bytes);
      keys.push(key);
      metadata.push(options?.httpMetadata);
      puts += 1;
      return { key, size: bytes.byteLength, etag: "fixture" };
    },
    head: async (key) => {
      heads += 1;
      return objects.has(key) ? { key, size: objects.get(key)!.byteLength, etag: "fixture" } : null;
    },
    delete: async (key) => {
      deletes += 1;
      if (!retainAfterDelete) for (const item of Array.isArray(key) ? key : [key]) objects.delete(item);
    },
  };
}
