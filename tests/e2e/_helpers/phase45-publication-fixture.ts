import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { handleAdmin } from "../../../workers/phase1-foundation/src/admin";
import type { Env, D1Database, D1PreparedStatement, D1Result, R2Bucket, R2ObjectBody } from "../../../workers/phase1-foundation/src";
import { handleOwnerRoute } from "../../../workers/phase1-foundation/src/owner-service/routes";
import { buildPublicationManifest, hashSerializedManifest } from "../../../workers/phase1-foundation/src/publication/manifest";
import type { PagesArtifact, PagesPromotionInput, PagesPromotionProvider } from "../../../workers/phase1-foundation/src/publication/static-pages/promotion";

const businessId = "phase45-publication-business";
const pageId = "phase45-publication-main";
const branchId = "phase45-publication-branch";
const branchPublicationId = "phase45-branch-publication";
const owner = { issuer: "https://phase45.local.test", subject: "phase45-publication-owner" };
const admin = { subject: "phase45-publication-admin", active: true, globalCapabilities: ["publish"], businessCapabilities: {} };

type StoredObject = { bytes: Uint8Array; contentType: string };

export type Phase45PublicationFixture = {
  businessId: string;
  pageId: string;
  branchId: string;
  previousPublicationId: string;
  branchPublicationId: string;
  database: DatabaseSync;
  env: Env;
  provider: PagesPromotionProvider;
  visibleArtifacts: Map<string, PagesArtifact>;
  promotionArtifactOperations: { phase: "prepare" | "promoteProduction"; candidateId: string; artifactPaths: string[] }[];
  assets(path: string): { body: string; contentType: string } | null;
  ownerRoute(request: Request): Promise<Response>;
  adminRoute(request: Request): Promise<Response>;
  publicRoute(path: string): Response;
  failNextPreview(): void;
  close(): void;
};

export async function createPhase45PublicationFixture(): Promise<Phase45PublicationFixture> {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const migrationRoot = "infra/cloudflare/d1/migrations";
  for (const migration of readdirSync(migrationRoot).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    database.exec(readFileSync(`${migrationRoot}/${migration}`, "utf8"));
  }

  const objects = new Map<string, StoredObject>();
  const visibleArtifacts = new Map<string, PagesArtifact>();
  const promotionArtifactOperations: Phase45PublicationFixture["promotionArtifactOperations"] = [];
  const bucket = createBucket(objects);
  seed(database);
  const previousPublicationId = "phase45-previous-publication";
  const previousHtml = new TextEncoder().encode("<!doctype html><html><body><main><h1>Previously published profile</h1><p>Original owner content</p></main></body></html>");
  const previousKey = `public/publications/${previousPublicationId}/index.html`;
  objects.set(previousKey, { bytes: previousHtml, contentType: "text/html; charset=utf-8" });
  const manifest = await buildPublicationManifest({ identity: { candidateId: previousPublicationId, publicationId: previousPublicationId, publicationVersion: 1 }, htmlKey: previousKey, htmlBytes: previousHtml, media: [] });
  const serializedManifest = await hashSerializedManifest(manifest);
  const previousSnapshot = JSON.stringify({ page: { id: pageId, businessId, pageType: "main", hasMenu: false, slug: "phase45-publication-main" }, business: { id: businessId, name: "Phase 4.5 Synthetic Studio", category: "services", status: "active" }, sections: [] });
  database.prepare(`INSERT INTO page_publications (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
    VALUES (?,?,1,?,?,?,?,?,'now','now')`).run(previousPublicationId, pageId, previousSnapshot, previousKey, serializedManifest.manifestJson, serializedManifest.manifestSha256, admin.subject);
  database.prepare("UPDATE business_pages SET published_publication_id=?,is_active=1 WHERE id=?").run(previousPublicationId, pageId);
  const branchHtml = new TextEncoder().encode("<!doctype html><html><body><h1>Unchanged branch publication</h1></body></html>");
  const branchKey = `public/publications/${branchPublicationId}/index.html`;
  objects.set(branchKey, { bytes: branchHtml, contentType: "text/html; charset=utf-8" });
  const branchManifest = await buildPublicationManifest({ identity: { candidateId: branchPublicationId, publicationId: branchPublicationId, publicationVersion: 1 }, htmlKey: branchKey, htmlBytes: branchHtml, media: [] });
  const serializedBranchManifest = await hashSerializedManifest(branchManifest);
  const branchSnapshot = JSON.stringify({ page: { id: branchId, businessId, pageType: "branch", hasMenu: false, slug: "phase45-publication-branch" }, business: { id: businessId, name: "Phase 4.5 Synthetic Branch", category: "services", status: "active" }, sections: [] });
  database.prepare(`INSERT INTO page_publications (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
    VALUES (?,?,1,?,?,?,?,?,'now','now')`).run(branchPublicationId, branchId, branchSnapshot, branchKey, serializedBranchManifest.manifestJson, serializedBranchManifest.manifestSha256, admin.subject);
  database.prepare("UPDATE business_pages SET published_publication_id=?,is_active=1 WHERE id=?").run(branchPublicationId, branchId);
  visibleArtifacts.set("/b/phase45-publication-main", { path: "/b/phase45-publication-main", contentType: "text/html; charset=utf-8", bytes: previousHtml });
  visibleArtifacts.set("/b/phase45-publication-branch", { path: "/b/phase45-publication-branch", contentType: "text/html; charset=utf-8", bytes: branchHtml });

  let shouldFailNextPreview = false;
  let productionStatusChecks = 0;
  let pendingProductionArtifacts: readonly PagesArtifact[] = [];
  const provider: PagesPromotionProvider = {
    isProductionConfigured: () => true,
    async prepare(input) {
      promotionArtifactOperations.push({ phase: "prepare", candidateId: input.candidateId, artifactPaths: input.artifacts.map((artifact) => artifact.path) });
      if (shouldFailNextPreview) {
        shouldFailNextPreview = false;
        return { status: "failed", promotionId: "phase45-preview-failure", errorCode: "synthetic_candidate_verification_failure" };
      }
      if (!verifyArtifacts(input)) return { status: "failed", promotionId: "phase45-preview-integrity-failure", errorCode: "synthetic_candidate_hash_mismatch" };
      return { status: "prepared", promotionId: `phase45-${input.candidateId}`, previewDeploymentId: `preview-${input.candidateId}`, previewOrigin: "https://preview.phase45.local.test", verifiedRouteCount: input.expectedRoutes.length };
    },
    async promoteProduction(input) {
      promotionArtifactOperations.push({ phase: "promoteProduction", candidateId: input.candidateId, artifactPaths: input.artifacts.map((artifact) => artifact.path) });
      if (!verifyArtifacts(input)) return { status: "failed", promotionId: "phase45-production-integrity-failure", errorCode: "synthetic_candidate_hash_mismatch" };
      pendingProductionArtifacts = input.artifacts;
      productionStatusChecks = 0;
      if (input.candidateId.startsWith("rollback_")) {
        activateVisibleArtifacts(pendingProductionArtifacts, visibleArtifacts);
        return { status: "delivered", promotionId: `phase45-${input.candidateId}`, deploymentId: `production-${input.candidateId}`, verifiedRouteCount: input.expectedRoutes.length };
      }
      return { status: "in_progress", promotionId: `phase45-${input.candidateId}`, deploymentId: `production-${input.candidateId}`, verifiedRouteCount: 0 };
    },
    async getStatus(input) {
      if (input.phase === "preview") return { status: "prepared", promotionId: input.promotionId, previewDeploymentId: input.deploymentId, verifiedRouteCount: input.expectedRoutes.length };
      productionStatusChecks += 1;
      if (productionStatusChecks < 2) return { status: "in_progress", promotionId: input.promotionId, deploymentId: input.deploymentId, verifiedRouteCount: 0 };
      activateVisibleArtifacts(pendingProductionArtifacts, visibleArtifacts);
      return { status: "delivered", promotionId: input.promotionId, deploymentId: input.deploymentId, verifiedRouteCount: input.expectedRoutes.length };
    },
  };

  const env = {
    APP_ENV: "development",
    ACCESS_TEAM_DOMAIN: "phase45.local.test",
    ACCESS_AUD: "phase45-admin-audience",
    OWNER_ACCESS_AUD: "phase45-owner-audience",
    NEXTAP_DB: sqliteD1(database),
    NEXTAP_PRIVATE_MEDIA: bucket,
    NEXTAP_PUBLIC_MEDIA: bucket,
    NEXTAP_PUBLIC_MEDIA_BASE_URL: "https://media.phase45.local.test",
  } as unknown as Env;

  return {
    businessId, pageId, branchId, previousPublicationId, branchPublicationId, database, env, provider, visibleArtifacts,
    promotionArtifactOperations,
    assets(path) {
      const assetPath = path === "/owner" || path === "/owner/" ? "/owner/index.html" : path;
      const allowed = new Set(["/owner/index.html", "/owner/app.js", "/owner/catalog.js", "/owner/styles.css", "/nextap_logo_vector.svg", "/fonts/alexandria-400.v1.woff2", "/fonts/alexandria-600.v1.woff2", "/fonts/alexandria-700.v1.woff2"]);
      if (!allowed.has(assetPath)) return null;
      const bytes = readFileSync(`workers/owner-service/public${assetPath}`, "utf8");
      const contentType = assetPath.endsWith(".js") ? "text/javascript; charset=utf-8" : assetPath.endsWith(".css") ? "text/css; charset=utf-8" : assetPath.endsWith(".svg") ? "image/svg+xml" : assetPath.endsWith(".woff2") ? "font/woff2" : "text/html; charset=utf-8";
      return { body: bytes, contentType };
    },
    ownerRoute(request) {
      return handleOwnerRoute(request, env, async () => owner, provider).then((response) => response ?? new Response("Not found", { status: 404 }));
    },
    adminRoute(request) {
      return handleAdmin(request, env, admin, provider);
    },
    publicRoute(path) {
      const artifact = visibleArtifacts.get(path);
      if (!artifact) return new Response("Not found", { status: 404 });
      const body = new ArrayBuffer(artifact.bytes.byteLength);
      new Uint8Array(body).set(artifact.bytes);
      return new Response(body, { headers: { "content-type": artifact.contentType, "cache-control": "public, max-age=60" } });
    },
    failNextPreview() { shouldFailNextPreview = true; },
    close() { database.close(); },
  };
}

function seed(database: DatabaseSync): void {
  database.prepare("INSERT INTO businesses (id,name,category,status,created_at,updated_at) VALUES (?, 'Phase 4.5 Synthetic Studio','services','active','now','now')").run(businessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,template,created_at,updated_at) VALUES (?,?,'main','professional','now','now')").run(pageId, businessId);
  database.prepare("INSERT INTO business_pages (id,business_id,page_type,branch_name,template,created_at,updated_at) VALUES (?,?,'branch','Branch','professional','now','now')").run(branchId, businessId);
  database.prepare("INSERT INTO owner_identities (id,issuer,subject,email,email_key,created_at,updated_at) VALUES ('phase45-owner',?,?, 'owner@phase45.local.test','owner@phase45.local.test','now','now')").run(owner.issuer, owner.subject);
  database.prepare("INSERT INTO owner_memberships (id,business_id,identity_id,role,created_at,updated_at) VALUES ('phase45-owner-membership',?,'phase45-owner','owner','now','now')").run(businessId);
  database.prepare("INSERT INTO owner_service_settings (business_id,enabled,updated_by_subject,updated_at) VALUES (?,1,?,'now')").run(businessId, admin.subject);
  for (const [targetPageId, slug, label] of [[pageId, "phase45-publication-main", "Main page"], [branchId, "phase45-publication-branch", "Branch page"]]) {
    database.prepare("INSERT INTO owner_page_drafts (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,?,'now')").run(targetPageId, businessId, owner.subject);
    database.prepare("INSERT INTO page_assignment_revisions (page_id,business_id,updated_by_subject,updated_at) VALUES (?,?,?,'now')").run(targetPageId, businessId, admin.subject);
    database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES (?,?, 'profile',1,?,'now')").run(businessId, targetPageId, admin.subject);
    database.prepare("INSERT INTO page_sections (id,page_id,section_key,title,position,enabled,kind,content_json,created_at,updated_at) VALUES (?,?, 'hero','Hero',0,1,'hero',?,'now','now')").run(`${targetPageId}-hero`, targetPageId, JSON.stringify({ tagline: label, description: "Original owner content" }));
    database.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES (?,?, 'canonical','now')").run(slug, targetPageId);
  }
}

function verifyArtifacts(input: Pick<PagesPromotionInput, "artifacts" | "expectedRoutes">): boolean {
  const byPath = new Map(input.artifacts.map((artifact) => [artifact.path, artifact]));
  return input.expectedRoutes.length > 0 && input.expectedRoutes.every((route) => {
    const artifactPath = route.path.startsWith("/b/") ? `pages/${route.path.slice(3)}` : route.path;
    const artifact = byPath.get(artifactPath);
    return artifact !== undefined && artifact.contentType === (route.contentType ?? artifact.contentType) && createHash("sha256").update(artifact.bytes).digest("hex") === route.sha256;
  });
}

function activateVisibleArtifacts(artifacts: readonly PagesArtifact[], visible: Map<string, PagesArtifact>): void {
  for (const artifact of artifacts) {
    if (artifact.path.startsWith("pages/")) visible.set(`/b/${artifact.path.slice(6)}`, artifact);
  }
}

function createBucket(objects: Map<string, StoredObject>): R2Bucket {
  return {
    async put(key, value, options) {
      const bytes = await toBytes(value);
      objects.set(key, { bytes, contentType: options?.httpMetadata?.contentType ?? "application/octet-stream" });
      return { key, size: bytes.byteLength, etag: "synthetic-etag", httpMetadata: options?.httpMetadata };
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(object.bytes); controller.close(); } });
      return { key, size: object.bytes.byteLength, etag: "synthetic-etag", httpEtag: '"synthetic-etag"', body, httpMetadata: { contentType: object.contentType }, writeHttpMetadata(headers) { headers.set("content-type", object.contentType); } } as R2ObjectBody;
    },
    async head(key) {
      const object = objects.get(key);
      return object ? { key, size: object.bytes.byteLength, etag: "synthetic-etag", httpMetadata: { contentType: object.contentType } } : null;
    },
    async delete(key) { for (const item of Array.isArray(key) ? key : [key]) objects.delete(item); },
    async list({ prefix }) { return { objects: [...objects.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key, uploaded: new Date(0) })), truncated: false }; },
  };
}

async function toBytes(value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob): Promise<Uint8Array> {
  if (typeof value === "string") return new TextEncoder().encode(value);
  if (value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
  if (value instanceof ReadableStream) return new Uint8Array(await new Response(value).arrayBuffer());
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice();
}

function sqliteD1(database: DatabaseSync): D1Database {
  type BoundStatement = D1PreparedStatement & { sql: string; values: unknown[] };
  const prepare = (sql: string): BoundStatement => {
    const statement = {
      sql,
      values: [] as unknown[],
      bind(...values: unknown[]) { this.values = values; return this; },
      async first<T>() { return database.prepare(sql).get(...this.values as never[]) as T | undefined ?? null; },
      async all<T>() { return { success: true, results: database.prepare(sql).all(...this.values as never[]) as T[], meta: d1Meta() }; },
      async run<T>() { const result = database.prepare(sql).run(...this.values as never[]); return { success: true, results: [], meta: { ...d1Meta(), changes: Number(result.changes) } } as D1Result<T>; },
    } as BoundStatement;
    return statement;
  };
  return {
    prepare,
    async batch<T>(statements: D1PreparedStatement[]) {
      database.exec("BEGIN");
      try {
        const results: D1Result<T>[] = [];
        for (const statement of statements as BoundStatement[]) results.push(await prepare(statement.sql).bind(...statement.values).run<T>());
        database.exec("COMMIT");
        return results;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function d1Meta() { return { changes: 0, duration: 0, last_row_id: 0, rows_read: 0, rows_written: 0 }; }
