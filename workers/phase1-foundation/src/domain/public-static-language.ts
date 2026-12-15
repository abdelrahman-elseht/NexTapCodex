// Owns the second-language copies on the static public host: `b/<slug>/en` or `b/<slug>/ar`, the same page in the other
// language when the owner turned the language switch on (profile-translations.ts, publication-pages.ts). Reads which page
// a publication's manifest names and keeps the copies in step with the live publication.
// Excludes the page's own copy, the free and waiter pages and purging (public-static-host.ts calls this and purges).
//
// Map: staticLanguagePageKey, LanguagePage, languagePageOf, syncLanguagePages.
import type { R2Bucket } from "@cloudflare/workers-types";
import { sha256Hex } from "./digests";

export type PageLanguage = "en" | "ar";
const PAGE_LANGUAGES: readonly PageLanguage[] = ["en", "ar"];

/** The same page in its second language. */
export const staticLanguagePageKey = (slug: string, language: PageLanguage) => `b/${slug}/${language}`;

export interface LanguagePage { language: PageLanguage; key: string; sha256: string; byteLength: number }

/** The second-language page a publication's manifest names, or null (switch off, or a publication from before it). */
export function languagePageOf(manifestJson: string | null): LanguagePage | null {
  try {
    const page = (JSON.parse(manifestJson ?? "null") as { languagePage?: LanguagePage | null } | null)?.languagePage;
    return page && (page.language === "en" || page.language === "ar") && typeof page.key === "string" && typeof page.sha256 === "string"
      && Number.isSafeInteger(page.byteLength) ? page : null;
  } catch { return null; }
}

/**
 * Makes `b/<slug>/en` and `b/<slug>/ar` match the live publication: its second-language page when the manifest names one
 * (verified against its SHA-256 before it is copied), nothing otherwise. ok is false when another write replaced a copy
 * first; paths are the addresses to purge (the ones that exist now or did until this sync).
 */
export async function syncLanguagePages(
  bucket: R2Bucket,
  slug: string,
  live: { publicationId: string; languagePage: LanguagePage | null } | null,
  httpMetadata: { contentType: string; cacheControl: string },
): Promise<{ ok: boolean; paths: string[] }> {
  let ok = true;
  const paths: string[] = [];
  for (const language of PAGE_LANGUAGES) {
    const key = staticLanguagePageKey(slug, language);
    const current = await bucket.head(key);
    const want = live?.languagePage?.language === language ? live.languagePage : null;
    if (current || want) paths.push(`/${key}`);
    if (!want || !live) {
      if (current) await bucket.delete(key);
      continue;
    }
    if (current?.customMetadata?.publicationId === live.publicationId) continue;
    const object = await bucket.get(want.key);
    const bytes = object ? new Uint8Array(await object.arrayBuffer()) : null;
    if (!bytes || bytes.byteLength !== want.byteLength || await sha256Hex(bytes) !== want.sha256) throw new Error("static_page_source_invalid");
    const written = await bucket.put(key, bytes, {
      onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" }, sha256: want.sha256,
      httpMetadata, customMetadata: { publicationId: live.publicationId, sha256: want.sha256 },
    });
    if (!written) ok = false;
  }
  return { ok, paths };
}
