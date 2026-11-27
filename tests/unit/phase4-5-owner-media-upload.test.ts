import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { uploadPrivateMedia } from "../../workers/phase1-foundation/src/owner-service/media-upload";
import { saveOwnerDraft } from "../../workers/phase1-foundation/src/owner-service/page-draft";
import type { D1Database, D1PreparedStatement, D1Result, R2Bucket } from "../../workers/phase1-foundation/src";
import type { OwnerAuthorizationContext } from "../../workers/phase1-foundation/src/owner-service/authorization";
import { validOnePixelPng } from "../fixtures/valid-1x1.png";

const databases: DatabaseSync[] = [];
const businessId = "media-page-business";
const pageId = "media-upload-page";
const otherPageId = "media-other-page";
const ownerIdentity = { issuer: "https://access.example", subject: "media-owner", email: "owner@example.test" };
const expectedRevisions = { draft: 0, page: 0, grant: 0, assignment: 0 };

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

describe("page-scoped owner media uploads", () => {
  it("records the authorized page on a new uploaded asset while leaving legacy assets nullable", async () => {
    const database = seededDatabase();
    const bucket = memoryBucket();
    const result = await uploadPrivateMedia({
      db: sqliteD1(database),
      bucket,
      actorSubject: ownerIdentity.subject,
      authorizedContext: authorizationContext(pageId),
      images: imageBinding(),
      request: new Request("https://owner.example.test/owner/pages/media-upload-page/media", {
        method: "POST",
        headers: { "content-type": "image/png", "idempotency-key": "page-image-upload-1" },
        body: validOnePixelPng(),
      }),
      expectedRevisions,
      expectedTargetModule: "catalog",
      requiredTargetCapability: "catalog:products_edit",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(database.prepare("SELECT business_id,owner_page_id FROM media_assets WHERE id=?").get(result.mediaAsset.id))
      .toEqual({ business_id: businessId, owner_page_id: pageId });
    expect(bucket.put).toHaveBeenCalledTimes(1);
    database.prepare(`INSERT INTO media_assets(id,business_id,object_key,content_type,size_bytes,created_at)
      VALUES('legacy-media',?,'pending/legacy-media','image/webp',10,'now')`).run(businessId);
    expect(database.prepare("SELECT owner_page_id FROM media_assets WHERE id='legacy-media'").get())
      .toEqual({ owner_page_id: null });
  });

  it("rejects malformed PNG bytes with plausible dimensions before private storage", async () => {
    const database = seededDatabase();
    const bucket = memoryBucket();
    const malformedPng = plausibleHeaderOnlyPng();
    const result = await uploadPrivateMedia({
      db: sqliteD1(database),
      bucket,
      actorSubject: ownerIdentity.subject,
      authorizedContext: authorizationContext(pageId),
      images: imageBinding(),
      request: new Request("https://owner.example.test/owner/pages/media-upload-page/media", {
        method: "POST",
        headers: { "content-type": "image/png", "idempotency-key": "malformed-page-image-upload" },
        body: malformedPng,
      }),
      expectedRevisions,
      expectedTargetModule: "catalog",
      requiredTargetCapability: "catalog:products_edit",
    });

    expect(result).toEqual({ ok: false, code: "invalid_still_image", status: 422 });
    expect(bucket.put).not.toHaveBeenCalled();
    expect(database.prepare("SELECT COUNT(*) AS count FROM media_assets").get()).toEqual({ count: 0 });
  });

  it("allows page references only for media uploaded through that exact page", () => {
    const database = seededDatabase();
    database.prepare(`INSERT INTO media_assets(id,business_id,owner_page_id,object_key,content_type,size_bytes,created_at)
      VALUES('main-media',?,?,'pending/main-media','image/webp',10,'now'),
        ('branch-media',?,?,'pending/branch-media','image/webp',10,'now')`)
      .run(businessId, pageId, businessId, otherPageId);

    expect(Number(database.prepare(`SELECT COUNT(*) AS count FROM media_assets
      WHERE id='main-media' AND business_id=? AND owner_page_id=?`).get(businessId, pageId)?.count)).toBe(1);
    expect(Number(database.prepare(`SELECT COUNT(*) AS count FROM media_assets
      WHERE id='branch-media' AND business_id=? AND owner_page_id=?`).get(businessId, pageId)?.count)).toBe(0);
    expect(() => database.prepare(`INSERT INTO media_assets(id,business_id,owner_page_id,object_key,content_type,size_bytes,created_at)
      VALUES('invalid-page-media',?,'missing-page','pending/invalid-page-media','image/webp',10,'now')`).run(businessId)).toThrow();
  });

  it("rejects another page's media in a gallery draft without changing either revision", async () => {
    const database = seededDatabase();
    database.prepare("INSERT INTO page_module_assignments(business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES(?,?,'gallery',1,'admin','now')")
      .run(businessId, pageId);
    database.prepare("INSERT INTO page_sections(id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at) VALUES('gallery-section',?,'gallery','Gallery',0,1,'gallery','{\"items\":[]}','now','now')")
      .run(pageId);
    database.prepare(`INSERT INTO media_assets(id,business_id,owner_page_id,object_key,content_type,size_bytes,created_at)
      VALUES('other-page-image',?,?, 'pending/other-page-image','image/png',45,'now')`)
      .run(businessId, otherPageId);

    const saved = await saveOwnerDraft({
      db: sqliteD1(database),
      identity: { issuer: ownerIdentity.issuer, subject: ownerIdentity.subject },
      businessId,
      pageId,
      expectedRevisions,
      currentRevisions: expectedRevisions,
      patch: { sections: [{ sectionId: "gallery-section", content: { items: [{ id: "photo", mediaId: "other-page-image" }] } }] },
      idempotencyKey: "cross-page-media-reference",
      operationId: "cross-page-media-operation",
      fingerprint: "cross-page-media-fingerprint",
      now: "2026-11-20T00:00:00.000Z",
    });

    expect(saved).toEqual({ ok: false, code: "revision_conflict" });
    expect(database.prepare("SELECT revision FROM owner_page_drafts WHERE page_id=?").get(pageId))
      .toEqual({ revision: 0 });
    expect(database.prepare("SELECT draft_revision FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ draft_revision: 0 });
  });

  it.each([
    { label: "service card imageMediaId", kind: "services", content: { cards: [{ title: "Coffee", imageMediaId: "other-page-image" }] } },
    { label: "service item imageMediaId fallback", kind: "services", content: { items: [{ title: "Coffee", imageMediaId: "other-page-image" }] } },
  ])("rejects another page's media in a $label draft", async ({ kind, content }) => {
    const database = seededDatabase();
    database.prepare("INSERT INTO page_module_assignments(business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES(?,?,'profile',1,'admin','now')")
      .run(businessId, pageId);
    database.prepare("INSERT INTO page_sections(id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at) VALUES('services-section',?,'services','Services',0,1,?,'{}','now','now')")
      .run(pageId, kind);
    database.prepare(`INSERT INTO media_assets(id,business_id,owner_page_id,object_key,content_type,size_bytes,created_at)
      VALUES('other-page-image',?,?, 'pending/other-page-image','image/png',45,'now')`)
      .run(businessId, otherPageId);

    const saved = await saveOwnerDraft({
      db: sqliteD1(database),
      identity: { issuer: ownerIdentity.issuer, subject: ownerIdentity.subject },
      businessId,
      pageId,
      expectedRevisions,
      currentRevisions: expectedRevisions,
      patch: { sections: [{ sectionId: "services-section", content }] },
      idempotencyKey: "cross-page-service-media-reference",
      operationId: "cross-page-service-media-operation",
      fingerprint: "cross-page-service-media-fingerprint",
      now: "2026-11-20T00:00:00.000Z",
    });

    expect(saved).toEqual({ ok: false, code: "revision_conflict" });
    expect(database.prepare("SELECT revision FROM owner_page_drafts WHERE page_id=?").get(pageId))
      .toEqual({ revision: 0 });
    expect(database.prepare("SELECT draft_revision FROM business_pages WHERE id=?").get(pageId))
      .toEqual({ draft_revision: 0 });
  });
});

function seededDatabase(): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  databases.push(database);
  const migrations = readdirSync("infra/cloudflare/d1/migrations").filter((name) => /^\d{4}_.*\.sql$/.test(name)).sort();
  for (const migration of migrations) database.exec(readFileSync(`infra/cloudflare/d1/migrations/${migration}`, "utf8"));
  database.prepare("INSERT INTO businesses(id,name,category,status,created_at,updated_at) VALUES(?,'Fixture','services','active','now','now')")
    .run(businessId);
  insertPage(database, pageId);
  insertPage(database, otherPageId);
  database.prepare("INSERT INTO owner_identities(id,issuer,subject,email,email_key,created_at,updated_at) VALUES('media-identity',?,?, 'owner@example.test','owner@example.test','now','now')")
    .run(ownerIdentity.issuer, ownerIdentity.subject);
  database.prepare("INSERT INTO owner_memberships(id,business_id,identity_id,role,created_at,updated_at) VALUES('media-membership',?,'media-identity','owner','now','now')")
    .run(businessId);
  database.prepare("INSERT INTO owner_service_settings(business_id,enabled,updated_by_subject,updated_at) VALUES(?,1,'admin','now')")
    .run(businessId);
  for (const scopedPageId of [pageId, otherPageId]) {
    database.prepare("INSERT INTO owner_page_drafts(page_id,business_id,updated_by_subject,updated_at) VALUES(?,?,'media-owner','now')")
      .run(scopedPageId, businessId);
    database.prepare("INSERT INTO page_assignment_revisions(page_id,business_id,updated_by_subject,updated_at) VALUES(?,?,'admin','now')")
      .run(scopedPageId, businessId);
    database.prepare("INSERT INTO page_module_assignments(business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES(?,?,'catalog',1,'admin','now')")
      .run(businessId, scopedPageId);
  }
  return database;
}

function insertPage(database: DatabaseSync, scopedPageId: string): void {
  if (scopedPageId === pageId) {
    database.prepare("INSERT INTO business_pages(id,business_id,page_type,template,created_at,updated_at) VALUES(?,?,'main','professional','now','now')")
      .run(scopedPageId, businessId);
    return;
  }
  database.prepare(`INSERT INTO business_pages(id,business_id,parent_page_id,page_type,branch_name,template,created_at,updated_at)
    VALUES(?,?,?,'branch','Other page','professional','now','now')`).run(scopedPageId,businessId,pageId);
}

function authorizationContext(scopedPageId: string): OwnerAuthorizationContext {
  return {
    identityId: "media-identity",
    membershipId: "media-membership",
    role: "owner",
    businessId,
    pageId: scopedPageId,
    capabilities: ["media:upload", "catalog:products_edit"],
    draftRevision: 0,
    pageRevision: 0,
    grantRevision: 0,
    assignmentRevision: 0,
    assignments: { catalog: { assigned: true, revision: 0 } },
  };
}

function sqliteD1(database: DatabaseSync): D1Database {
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
      database.exec("BEGIN");
      try {
        const results: D1Result<T>[] = [];
        for (const statement of statements) results.push(await statement.run<T>());
        database.exec("COMMIT");
        return results;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function memoryBucket(): R2Bucket {
  return {
    put: vi.fn(async () => ({}) as never),
  } as unknown as R2Bucket;
}

function plausibleHeaderOnlyPng(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(45));
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, 1);
  view.setUint32(20, 1);
  bytes[24] = 8;
  bytes[25] = 2;
  bytes.set([0x49, 0x45, 0x4e, 0x44], 37);
  return bytes;
}

function imageBinding() {
  return {
    input: (stream: ReadableStream<Uint8Array>) => ({
      transform: () => ({ output: async () => ({ response: async () => {
        const bytes = await new Response(stream).arrayBuffer();
        try {
          const webp = await sharp(bytes).webp().toBuffer();
          return new Response(webp, { headers: { "content-type": "image/webp" } });
        } catch {
          return new Response("invalid image", { status: 415, headers: { "content-type": "text/plain" } });
        }
      } }) }),
    }),
  };
}

function meta() {
  return { changes: 0, duration: 0, last_row_id: 0, rows_read: 0, rows_written: 0 };
}
