import type {
  PublicationManifestMediaV1,
  PublicationManifestV1,
  RendererMediaReference,
} from "../../publication-contracts";
import { inspectStillRaster } from "../../../../../src/lib/media/inspect";

export type ManifestObjectInput = {
  key: string;
  bytes: Uint8Array;
  contentType: string;
  sourceMediaIds?: readonly string[];
  width?: number;
  height?: number;
};

export type ManifestIdentity = Pick<PublicationManifestV1, "candidateId" | "publicationId" | "publicationVersion">;

export type ManifestR2Bucket = {
  get(key: string): Promise<{
    size: number;
    httpMetadata?: { contentType?: string };
    body: ReadableStream<Uint8Array>;
  } | null>;
};

export type ManifestVerificationError =
  | { code: "manifest_invalid"; reason: string; key?: string }
  | { code: "object_missing"; key: string }
  | { code: "object_read_failed"; key: string; reason: string }
  | { code: "object_length_mismatch"; key: string; expected: number; actual: number }
  | { code: "object_type_mismatch"; key: string; expected: string; actual: string | null }
  | { code: "object_hash_mismatch"; key: string; expected: string; actual: string }
  | { code: "object_dimensions_mismatch"; key: string; expected: { width: number; height: number }; actual: { width: number; height: number } | null }
  | { code: "media_reference_unresolved"; reference: string }
  | { code: "media_reference_unlisted"; reference: string };

export class ManifestVerificationException extends Error {
  constructor(readonly detail: ManifestVerificationError) {
    super(`${detail.code}${"key" in detail && detail.key ? `: ${detail.key}` : ""}`);
    this.name = "ManifestVerificationException";
  }
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes).buffer as ArrayBuffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildPublicationManifest(input: {
  identity: ManifestIdentity;
  htmlKey: string;
  htmlBytes: Uint8Array;
  media: readonly ManifestObjectInput[];
}): Promise<PublicationManifestV1> {
  const media: PublicationManifestMediaV1[] = await Promise.all(
    [...input.media]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map(async (item) => {
        const dimensions = inspectStillRaster(item.bytes);
        if ((item.width !== undefined || item.height !== undefined)
            && (!dimensions || item.width !== dimensions.width || item.height !== dimensions.height)) {
          throw new TypeError(`Media dimensions do not match bytes for ${item.key}.`);
        }
        return {
          kind: "media" as const,
          key: item.key as PublicationManifestMediaV1["key"],
          byteLength: item.bytes.byteLength,
          contentType: item.contentType,
          sha256: await sha256Hex(item.bytes),
          sourceMediaIds: [...(item.sourceMediaIds ?? [])].sort(),
          ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}),
        };
      }),
  );
  return {
    version: 1,
    candidateId: input.identity.candidateId,
    publicationId: input.identity.publicationId,
    publicationVersion: input.identity.publicationVersion,
    html: {
      kind: "html",
      key: input.htmlKey,
      byteLength: input.htmlBytes.byteLength,
      contentType: "text/html; charset=utf-8",
      sha256: await sha256Hex(input.htmlBytes),
    },
    media,
  };
}

export function serializePublicationManifest(manifest: PublicationManifestV1): string {
  return JSON.stringify({
    version: manifest.version,
    candidateId: manifest.candidateId,
    publicationId: manifest.publicationId,
    publicationVersion: manifest.publicationVersion,
    html: {
      kind: manifest.html.kind,
      key: manifest.html.key,
      byteLength: manifest.html.byteLength,
      contentType: manifest.html.contentType,
      sha256: manifest.html.sha256,
    },
    media: [...manifest.media]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((item) => ({
        kind: item.kind,
        key: item.key,
        byteLength: item.byteLength,
        contentType: item.contentType,
        sha256: item.sha256,
        sourceMediaIds: [...item.sourceMediaIds].sort(),
        ...(item.width !== undefined && item.height !== undefined ? { width: item.width, height: item.height } : {}),
      })),
  });
}

export async function hashSerializedManifest(manifest: PublicationManifestV1): Promise<{ manifestJson: string; manifestSha256: string }> {
  const manifestJson = serializePublicationManifest(manifest);
  return { manifestJson, manifestSha256: await sha256Hex(new TextEncoder().encode(manifestJson)) };
}

export async function verifyPublicationManifest(
  bucket: ManifestR2Bucket,
  manifest: PublicationManifestV1,
  references: readonly RendererMediaReference[],
  publicMediaBaseUrl?: string,
): Promise<readonly string[]> {
  const listed = new Map<string, PublicationManifestMediaV1>(manifest.media.map((item) => [item.key, item]));
  const html = await readUtf8(bucket, manifest.html);
  if (listed.size !== manifest.media.length) throw new ManifestVerificationException({ code: "manifest_invalid", reason: "duplicate_media_key" });
  const rendererReferences = new Set<string>();
  for (const reference of references) {
    rendererReferences.add(reference.publicKey);
    const media = listed.get(reference.publicKey);
    if (media && (reference.width !== undefined || reference.height !== undefined)
        && (reference.width !== media.width || reference.height !== media.height)) {
      throw new ManifestVerificationException({
        code: "manifest_invalid",
        reason: "renderer_media_dimensions_mismatch",
        key: reference.publicKey,
      });
    }
  }
  const htmlReferences = new Set<string>();
  const rawUrls = extractHtmlMediaReferences(html);
  if (rawUrls.length > 0 && !publicMediaBaseUrl) {
    throw new ManifestVerificationException({ code: "manifest_invalid", reason: "public_media_base_url_required" });
  }
  if (publicMediaBaseUrl) {
    for (const value of rawUrls) htmlReferences.add(mediaKeyFromUrl(value, publicMediaBaseUrl, listed));
  }
  for (const key of new Set([...rendererReferences, ...htmlReferences])) {
    if (!listed.has(key)) throw new ManifestVerificationException({ code: "media_reference_unlisted", reference: key });
    if (!htmlReferences.has(key) || !rendererReferences.has(key)) {
      throw new ManifestVerificationException({ code: "media_reference_unresolved", reference: key });
    }
  }
  for (const item of manifest.media) {
    if (!htmlReferences.has(item.key) || !rendererReferences.has(item.key)) {
      throw new ManifestVerificationException({ code: "media_reference_unresolved", reference: item.key });
    }
  }

  const keys = [manifest.html, ...manifest.media];
  for (const artifact of keys) {
    const bytes = await readAndVerify(bucket, artifact);
    if (artifact.kind === "html") {
      if (new TextDecoder("utf-8", { fatal: true }).decode(bytes) !== html) {
        throw new ManifestVerificationException({ code: "manifest_invalid", key: artifact.key, reason: "html_decode_mismatch" });
      }
    } else if (artifact.width !== undefined || artifact.height !== undefined) {
      const actual = inspectStillRaster(bytes);
      if (!actual || artifact.width !== actual.width || artifact.height !== actual.height) {
        throw new ManifestVerificationException({
          code: "object_dimensions_mismatch",
          key: artifact.key,
          expected: { width: artifact.width ?? 0, height: artifact.height ?? 0 },
          actual,
        });
      }
    }
  }
  return keys.map((artifact) => artifact.key);
}

async function readUtf8(bucket: ManifestR2Bucket, artifact: PublicationManifestV1["html"]): Promise<string> {
  const bytes = await readAndVerify(bucket, artifact);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ManifestVerificationException({ code: "manifest_invalid", key: artifact.key, reason: "html_not_utf8" });
  }
}

async function readAndVerify(
  bucket: ManifestR2Bucket,
  artifact: { key: string; byteLength: number; contentType: string; sha256: string },
): Promise<Uint8Array> {
  let object: Awaited<ReturnType<ManifestR2Bucket["get"]>>;
  try {
    object = await bucket.get(artifact.key);
  } catch (error) {
    throw new ManifestVerificationException({ code: "object_read_failed", key: artifact.key, reason: errorMessage(error) });
  }
  if (!object) throw new ManifestVerificationException({ code: "object_missing", key: artifact.key });
  const actualType = object.httpMetadata?.contentType ?? null;
  if (actualType !== artifact.contentType) {
    throw new ManifestVerificationException({ code: "object_type_mismatch", key: artifact.key, expected: artifact.contentType, actual: actualType });
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await new Response(object.body).arrayBuffer());
  } catch (error) {
    throw new ManifestVerificationException({ code: "object_read_failed", key: artifact.key, reason: errorMessage(error) });
  }
  if (object.size !== artifact.byteLength || bytes.byteLength !== artifact.byteLength) {
    throw new ManifestVerificationException({ code: "object_length_mismatch", key: artifact.key, expected: artifact.byteLength, actual: bytes.byteLength });
  }
  const actualHash = await sha256Hex(bytes);
  if (actualHash !== artifact.sha256) {
    throw new ManifestVerificationException({ code: "object_hash_mismatch", key: artifact.key, expected: artifact.sha256, actual: actualHash });
  }
  return bytes;
}

function extractHtmlMediaReferences(html: string): string[] {
  const references: string[] = [];
  const attribute = /\b(?:src|poster|href|srcset)\s*=\s*(["'])(.*?)\1/gi;
  for (const match of html.matchAll(attribute)) {
    for (const part of match[2].split(",")) {
      const value = part.trim().split(/\s+/, 1)[0];
      if (value.includes("public/media/")) references.push(value);
    }
  }
  return references;
}

function mediaKeyFromUrl(value: string, baseUrl: string, listed: ReadonlyMap<string, PublicationManifestMediaV1>): string {
  let url: URL;
  let base: URL;
  try {
    url = new URL(value);
    base = new URL(baseUrl);
  } catch {
    throw new ManifestVerificationException({ code: "manifest_invalid", reason: "media_url_invalid" });
  }
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash
    || url.origin !== base.origin || url.username || url.password || url.search || url.hash) {
    throw new ManifestVerificationException({ code: "manifest_invalid", reason: "media_url_origin_or_suffix_invalid" });
  }
  const prefix = base.pathname.replace(/\/$/, "");
  const path = url.pathname;
  if (!path.startsWith(`${prefix}/`)) {
    throw new ManifestVerificationException({ code: "manifest_invalid", reason: "media_url_path_invalid" });
  }
  const key = path.slice(prefix.length + 1);
  if (!key || key.startsWith("/") || key.split("/").some((segment) => segment === "." || segment === "..")
    || key.includes("%") || !key.startsWith("public/media/")) {
    throw new ManifestVerificationException({ code: "manifest_invalid", reason: "media_url_path_invalid" });
  }
  const matches = [...listed.keys()].filter((candidate) => candidate === key);
  if (matches.length !== 1) throw new ManifestVerificationException({ code: "media_reference_unlisted", reference: key });
  const expected = new URL(`${prefix}/${key}`, base.origin);
  if (url.href !== expected.href) throw new ManifestVerificationException({ code: "manifest_invalid", reason: "media_url_not_canonical" });
  return matches[0];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
